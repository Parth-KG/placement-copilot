"""Placement tracker as an MCP server.

Why MCP: the tracker is a clean boundary. The agent talks to it through the
same protocol any MCP client uses, so any desktop MCP client can use the
exact same tracker with no extra code.

Storage: SQLAlchemy Core, so the same code runs on SQLite locally and on
Postgres (Neon) when DATABASE_URL is set.

Owners: every row belongs to an owner, the visitor's browser id, so each visitor of the public
app has their own tracker, reminders and saved notes. Every tool takes `owner`; the agent fills
it in from the run, never the model. Standalone use (an MCP client on your own machine) gets
the default owner "public".

Run standalone:  python -m app.tracker_server   (speaks MCP over stdio)
"""
import os
from datetime import date, datetime, timedelta

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel
from sqlalchemy import (JSON, Column, DateTime, Integer, MetaData, String, Table, Text, create_engine, delete,
                        insert, inspect, select, text, update)

metadata = MetaData()
PUBLIC = "public"  # the owner when no browser id is given


def owner_column() -> Column:
    return Column("owner", String(64), nullable=False, server_default=PUBLIC, index=True)

applications = Table(
    "applications", metadata,
    Column("id", Integer, primary_key=True),
    Column("company", String(200), nullable=False),
    Column("role", String(200), nullable=False),
    Column("registration_deadline", DateTime, nullable=True),
    Column("test_dates", JSON, nullable=False),  # list of "YYYY-MM-DD" strings
    Column("status", String(50), nullable=False),
    Column("notes", Text, nullable=True),
    Column("created_at", DateTime, nullable=False),
    owner_column(),
)

notes = Table(  # markdown notes the agent writes after an approved add (its long-term memory)
    "notes", metadata,
    Column("id", Integer, primary_key=True),
    Column("company", String(200), nullable=False),
    Column("markdown", Text, nullable=False),
    Column("created_at", DateTime, nullable=False),
    owner_column(),
)

reminders = Table(
    "reminders", metadata,
    Column("id", Integer, primary_key=True),
    Column("title", String(300), nullable=False),
    Column("due_at", DateTime, nullable=False),
    Column("created_at", DateTime, nullable=False),
    owner_column(),
)


def add_owner_column(engine) -> None:
    """One-column migration on startup. create_all() only creates missing tables; it does not change
    existing ones, so tables made before owners existed (on Neon) get the column here. Old rows become
    "public". For anything bigger than this I would use Alembic."""
    names = inspect(engine).get_table_names()
    with engine.begin() as conn:
        for table in (applications, notes, reminders):
            if table.name in names and "owner" not in {c["name"] for c in inspect(conn).get_columns(table.name)}:
                conn.execute(text(f"ALTER TABLE {table.name} ADD COLUMN owner VARCHAR(64) NOT NULL DEFAULT '{PUBLIC}'"))


# ---------- Tool outputs ----------

class Application(BaseModel):
    id: int
    company: str
    role: str
    registration_deadline: datetime | None
    test_dates: list[date]
    status: str
    notes: str | None


class ApplicationList(BaseModel):
    applications: list[Application]


class Conflict(BaseModel):
    date: date
    clashes_with: str  # "Company (Role)"
    clash_date: date
    kind: str  # "same day" or "next/previous day"


class ConflictList(BaseModel):
    conflicts: list[Conflict]
    already_tracked: list[str] = []  # "Company (Role)" rows for the same company: not a clash


class Note(BaseModel):
    id: int
    company: str
    markdown: str


class NoteList(BaseModel):
    notes: list[Note]


class NoteDeleted(BaseModel):
    deleted: bool  # a typed result, so the MCP client gets structured output (a plain dict comes back empty)


class Reminder(BaseModel):
    id: int
    title: str
    due_at: datetime
    ics: str  # calendar file text the UI offers as a download


def _row_to_app(row) -> Application:
    return Application(id=row.id, company=row.company, role=row.role,
                       registration_deadline=row.registration_deadline,
                       test_dates=[date.fromisoformat(d) for d in row.test_dates],
                       status=row.status, notes=row.notes)


def make_ics(title: str, due_at: datetime, uid: int) -> str:
    stamp = due_at.strftime("%Y%m%dT%H%M%S")
    return "\r\n".join([
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Placement Copilot//EN",
        "BEGIN:VEVENT", f"UID:reminder-{uid}@placement-copilot", f"DTSTAMP:{stamp}",
        f"DTSTART:{stamp}", f"SUMMARY:{title}",
        "BEGIN:VALARM", "TRIGGER:-PT12H", "ACTION:DISPLAY", f"DESCRIPTION:{title}", "END:VALARM",
        "END:VEVENT", "END:VCALENDAR", "",
    ])


def build_server(db_url: str) -> MCPServer:
    # pool_pre_ping: check a pooled connection before using it. Neon closes idle connections, and without
    # this the first query after a quiet spell failed live (#47: "Error executing tool notes_list").
    # pool_recycle replaces connections older than 4 minutes before the server can drop them.
    engine = create_engine(db_url, pool_pre_ping=True, pool_recycle=240)
    metadata.create_all(engine)
    add_owner_column(engine)
    server = MCPServer("placement-tracker", instructions="A student's campus placement tracker.")

    @server.tool()
    def tracker_add(company: str, role: str, registration_deadline: datetime | None = None,
                    test_dates: list[date] | None = None, notes: str | None = None,
                    owner: str = PUBLIC) -> Application:
        """Add a role to the placement tracker. Refuses an exact duplicate (same company and role)."""
        dates = [d.isoformat() for d in (test_dates or [])]
        for app in tracker_list(owner).applications:
            if _same(app.company, company) and _same(app.role, role):
                raise ToolError(f"Already tracked: {app.company} ({app.role}), id {app.id}.")
        with engine.begin() as conn:
            new_id = conn.execute(insert(applications).values(
                company=company, role=role, registration_deadline=registration_deadline,
                test_dates=dates, status="interested", notes=notes, created_at=datetime.now(), owner=owner,
            )).inserted_primary_key[0]
            row = conn.execute(select(applications).where(applications.c.id == new_id)).one()
        return _row_to_app(row)

    @server.tool()
    def tracker_list(owner: str = PUBLIC) -> ApplicationList:
        """List every role in this owner's tracker, newest first."""
        with engine.connect() as conn:
            rows = conn.execute(select(applications).where(applications.c.owner == owner)
                                .order_by(applications.c.id.desc())).all()
        return ApplicationList(applications=[_row_to_app(r) for r in rows])

    @server.tool()
    def tracker_conflicts(dates: list[date], company: str | None = None, owner: str = PUBLIC) -> ConflictList:
        """Find tracked tests or drives on the same day as, or the day next to, any of these dates.
        Rows for the same company are reported as already tracked, not as clashes."""
        found, tracked = [], []
        for app in tracker_list(owner).applications:
            if company and _same(app.company, company):
                tracked.append(f"{app.company} ({app.role})")
                continue
            for theirs in app.test_dates:
                for ours in dates:
                    gap = abs((theirs - ours).days)
                    if gap <= 1:
                        found.append(Conflict(date=ours, clashes_with=f"{app.company} ({app.role})",
                                              clash_date=theirs,
                                              kind="same day" if gap == 0 else "next/previous day"))
        return ConflictList(conflicts=found, already_tracked=tracked)

    @server.tool()
    def reminder_create(title: str, due_at: datetime, owner: str = PUBLIC) -> Reminder:
        """Store a deadline reminder and return it as an .ics calendar file."""
        with engine.begin() as conn:
            new_id = conn.execute(insert(reminders).values(
                title=title, due_at=due_at, created_at=datetime.now(), owner=owner)).inserted_primary_key[0]
        return Reminder(id=new_id, title=title, due_at=due_at, ics=make_ics(title, due_at, new_id))

    @server.tool()
    def note_save(company: str, markdown: str, owner: str = PUBLIC) -> Note:
        """Save a markdown note about a company, so this owner's later runs can retrieve it."""
        with engine.begin() as conn:
            new_id = conn.execute(insert(notes).values(
                company=company, markdown=markdown, created_at=datetime.now(), owner=owner)).inserted_primary_key[0]
        return Note(id=new_id, company=company, markdown=markdown)

    @server.tool()
    def notes_list(owner: str = PUBLIC) -> NoteList:
        """Every note this owner's runs saved, newest first."""
        with engine.connect() as conn:
            rows = conn.execute(select(notes).where(notes.c.owner == owner).order_by(notes.c.id.desc())).all()
        return NoteList(notes=[Note(id=r.id, company=r.company, markdown=r.markdown) for r in rows])

    @server.tool()
    def note_update(id: int, markdown: str, owner: str = PUBLIC) -> Note:
        """Replace the text of one of this owner's saved notes (the student correcting the agent's memory)."""
        if not markdown.strip():
            raise ToolError("A note cannot be empty. Delete it instead.")
        mine = (notes.c.id == id) & (notes.c.owner == owner)  # another owner's note is treated as missing
        with engine.begin() as conn:
            if conn.execute(update(notes).where(mine).values(markdown=markdown)).rowcount == 0:
                raise ToolError(f"No note {id} for this browser.")
            row = conn.execute(select(notes).where(mine)).one()
        return Note(id=row.id, company=row.company, markdown=row.markdown)

    @server.tool()
    def note_delete(id: int, owner: str = PUBLIC) -> NoteDeleted:
        """Delete one of this owner's saved notes, so later runs stop using it."""
        with engine.begin() as conn:
            if conn.execute(delete(notes).where((notes.c.id == id) & (notes.c.owner == owner))).rowcount == 0:
                raise ToolError(f"No note {id} for this browser.")
        return NoteDeleted(deleted=True)

    return server


def _same(a: str, b: str) -> bool:
    return " ".join(a.lower().split()) == " ".join(b.lower().split())


def default_db_url() -> str:
    url = os.getenv("DATABASE_URL") or "sqlite:///tracker.db"
    # Neon gives "postgres://..." or "postgresql://..."; tell SQLAlchemy to use psycopg 3.
    return url.replace("postgres://", "postgresql+psycopg://", 1).replace("postgresql://", "postgresql+psycopg://", 1)


if __name__ == "__main__":
    build_server(default_db_url()).run("stdio")
