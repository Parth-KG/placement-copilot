"""Placement tracker as an MCP server.

Why MCP: the tracker is a clean boundary. The agent talks to it through the
same protocol any MCP client uses, so any desktop MCP client
can use the exact same tracker with no extra code.

Storage: SQLAlchemy Core, so the same code runs on SQLite locally and on
Postgres (Neon) when DATABASE_URL is set.

Run standalone:  python -m app.tracker_server   (speaks MCP over stdio)
"""
import os
from datetime import date, datetime, timedelta

from mcp.server import MCPServer
from pydantic import BaseModel
from sqlalchemy import (JSON, Column, DateTime, Integer, MetaData, String, Table, Text, create_engine, insert,
                        select)

metadata = MetaData()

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
)

reminders = Table(
    "reminders", metadata,
    Column("id", Integer, primary_key=True),
    Column("title", String(300), nullable=False),
    Column("due_at", DateTime, nullable=False),
    Column("created_at", DateTime, nullable=False),
)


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
    engine = create_engine(db_url)
    metadata.create_all(engine)
    server = MCPServer("placement-tracker", instructions="A student's campus placement tracker.")

    @server.tool()
    def tracker_add(company: str, role: str, registration_deadline: datetime | None = None,
                    test_dates: list[date] | None = None, notes: str | None = None) -> Application:
        """Add a role to the placement tracker."""
        dates = [d.isoformat() for d in (test_dates or [])]
        with engine.begin() as conn:
            new_id = conn.execute(insert(applications).values(
                company=company, role=role, registration_deadline=registration_deadline,
                test_dates=dates, status="interested", notes=notes, created_at=datetime.now(),
            )).inserted_primary_key[0]
            row = conn.execute(select(applications).where(applications.c.id == new_id)).one()
        return _row_to_app(row)

    @server.tool()
    def tracker_list() -> ApplicationList:
        """List every role in the tracker, newest first."""
        with engine.connect() as conn:
            rows = conn.execute(select(applications).order_by(applications.c.id.desc())).all()
        return ApplicationList(applications=[_row_to_app(r) for r in rows])

    @server.tool()
    def tracker_conflicts(dates: list[date]) -> ConflictList:
        """Find tracked tests or drives on the same day as, or the day next to, any of these dates."""
        found = []
        for app in tracker_list().applications:
            for theirs in app.test_dates:
                for ours in dates:
                    gap = abs((theirs - ours).days)
                    if gap <= 1:
                        found.append(Conflict(date=ours, clashes_with=f"{app.company} ({app.role})",
                                              clash_date=theirs,
                                              kind="same day" if gap == 0 else "next/previous day"))
        return ConflictList(conflicts=found)

    @server.tool()
    def reminder_create(title: str, due_at: datetime) -> Reminder:
        """Store a deadline reminder and return it as an .ics calendar file."""
        with engine.begin() as conn:
            new_id = conn.execute(insert(reminders).values(
                title=title, due_at=due_at, created_at=datetime.now())).inserted_primary_key[0]
        return Reminder(id=new_id, title=title, due_at=due_at, ics=make_ics(title, due_at, new_id))

    return server


def default_db_url() -> str:
    url = os.getenv("DATABASE_URL") or "sqlite:///tracker.db"
    # Neon gives "postgres://..." or "postgresql://..."; tell SQLAlchemy to use psycopg 3.
    return url.replace("postgres://", "postgresql+psycopg://", 1).replace("postgresql://", "postgresql+psycopg://", 1)


if __name__ == "__main__":
    build_server(default_db_url()).run("stdio")
