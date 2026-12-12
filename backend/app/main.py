"""HTTP API. Streams agent events to the browser as Server-Sent Events.

POST /runs                 start a run, stream its events
POST /runs/{id}/stop       stop a run (the Stop button)
POST /actions/{id}         approve or reject a pending action, stream the rest of the run
POST /runs/{id}/track      the student's "Add to tracker anyway" after a finished run
GET  /tracker              list the tracker
GET  /profile              the demo profile (the form's starting values)
GET  /knowledge            the note files, and the notes the agent saved
PUT  /notes/{id}           the student edits a note the agent saved
DELETE /notes/{id}         the student deletes a note the agent saved
"""
import asyncio
import json
import os
import re
import time
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

load_dotenv()

from .agent import Agent  # noqa: E402
from .knowledge import read_files  # noqa: E402
from .mcp_tracker import TrackerToolError  # noqa: E402
from .models import Profile  # noqa: E402
from .llm import get_client  # noqa: E402
from .mcp_tracker import connect_tracker  # noqa: E402
from .observability import flush  # noqa: E402
from .profile import DEMO_PROFILE  # noqa: E402

MAX_NOTICE_CHARS = int(os.getenv("MAX_NOTICE_CHARS", "12000"))
MAX_NOTE_CHARS = 20000  # per edited note file
KEEPALIVE_SECONDS = 15.0  # an SSE comment this often while the agent waits, so proxies do not drop the stream
RUNS_PER_HOUR = int(os.getenv("RUNS_PER_HOUR", "20"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Start the MCP tracker server as a subprocess and keep one connection for the app's lifetime.
    async with connect_tracker() as tracker:
        app.state.agent = Agent(get_client(), tracker)
        yield
    flush()  # send any buffered traces before shutdown


app = FastAPI(title="Placement Copilot", lifespan=lifespan)


def allowed_origins() -> list[str]:
    # Browsers send the origin with no trailing slash, so a pasted "https://x.vercel.app/" would never match.
    raw = os.getenv("FRONTEND_ORIGINS", "http://localhost:3000")
    return [o.strip().strip("'\"").rstrip("/") for o in raw.split(",") if o.strip()]


app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins(),
    allow_methods=["*"], allow_headers=["*"],
)


# ---------- Simple per-IP rate limit (protects the Groq key on the public link) ----------

_recent_runs: dict[str, deque] = defaultdict(deque)


def check_rate_limit(ip: str) -> None:
    now, window = time.time(), _recent_runs[ip]
    while window and now - window[0] > 3600:
        window.popleft()
    if len(window) >= RUNS_PER_HOUR:
        raise HTTPException(429, f"Limit of {RUNS_PER_HOUR} runs per hour reached. Try again later.")
    window.append(now)


# ---------- Whose tracker: the browser id ----------
# No login. The browser makes a random id once (crypto.randomUUID) and sends it as X-Browser-Id on every
# request, so each visitor gets their own tracker. It is a hard-to-guess key, not a password: anyone who
# has it sees that tracker. Requests without it share the "public" tracker (older UIs, curl).

def browser_id(request: Request) -> str:
    value = request.headers.get("x-browser-id")
    if not value:
        return "public"
    if not re.fullmatch(r"[A-Za-z0-9-]{16,64}", value):
        raise HTTPException(422, "Bad X-Browser-Id header.")
    return value


def own_run(agent: Agent, run_id: str, request: Request):
    """A run, but only for the browser that started it. Anyone else gets a 404, as if it did not exist."""
    state = agent.runs.get(run_id)
    if state is None or state.owner != browser_id(request):
        raise HTTPException(404, "No such run.")
    return state


# ---------- SSE helper ----------

def sse(events: AsyncIterator[dict], agent: Agent, run_id: str) -> StreamingResponse:
    async def stream():
        # Seen live (#59): when Groq made the agent wait (per-minute limit), nothing was sent for over a minute,
        # the connection was cut on the way to the browser, and the run ended on screen with no result.
        # A comment line (": keep-alive") every 15 s keeps it open; the browser ignores lines without "data:".
        it = events.__aiter__()
        pending = None
        try:
            while True:
                if pending is None:
                    pending = asyncio.ensure_future(it.__anext__())
                done, _ = await asyncio.wait({pending}, timeout=KEEPALIVE_SECONDS)
                if not done:
                    yield ": keep-alive\n\n"
                    continue
                task, pending = pending, None
                try:
                    event = task.result()
                except StopAsyncIteration:
                    break
                yield f"data: {json.dumps(event, default=str)}\n\n"
        finally:
            if pending is not None:
                pending.cancel()
            # If the browser aborted (Stop button or closed tab) mid-run, stop the run too.
            state = agent.runs.get(run_id)
            if state and state.status == "running":
                agent.cancel(run_id)
    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------- Routes ----------

class RunRequest(BaseModel):
    notice_text: str
    # The student's own profile from the form. Optional: without it the demo profile is used.
    # Pydantic checks every limit (CGPA 0 to 10, percentages 0 to 100...), so a bad value is a 422, not a wrong verdict.
    profile: Profile | None = None
    # Note files the visitor edited in the notes box: {"companies/acme.md": "# Acme ..."}. This run only.
    note_edits: dict[str, str] | None = None


class Decision(BaseModel):
    approved: bool


class NoteEdit(BaseModel):
    markdown: str


class TrackRequest(BaseModel):
    reminder: bool = True  # also add the registration deadline reminder, if the notice has one


@app.get("/")
async def root():
    return {"name": "Placement Copilot API", "docs": "/docs", "health": "/health",
            "app": "Open the frontend to use the agent."}


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/profile")
async def profile():
    return DEMO_PROFILE


@app.post("/runs")
async def start_run(body: RunRequest, request: Request):
    text = body.notice_text.strip()
    if not text:
        raise HTTPException(422, "Paste a notice first.")
    if len(text) > MAX_NOTICE_CHARS:
        raise HTTPException(413, f"Notice is too long ({len(text)} characters, limit {MAX_NOTICE_CHARS}).")
    owner = browser_id(request)
    edits = body.note_edits or {}
    known = read_files()
    if unknown := sorted(set(edits) - set(known)):  # only existing files: no new paths, no "../"
        raise HTTPException(422, f"Unknown note file: {', '.join(unknown)}")
    if too_long := [p for p, t in edits.items() if len(t) > MAX_NOTE_CHARS]:
        raise HTTPException(413, f"Note too long (limit {MAX_NOTE_CHARS} characters): {', '.join(too_long)}")
    check_rate_limit(request.client.host if request.client else "unknown")
    agent: Agent = request.app.state.agent
    state = agent.start(text, body.profile or DEMO_PROFILE, edits, owner)
    return sse(agent.run(state), agent, state.id)


@app.post("/runs/{run_id}/stop")
async def stop_run(run_id: str, request: Request):
    agent: Agent = request.app.state.agent
    own_run(agent, run_id, request)
    agent.cancel(run_id)
    return {"stopped": True}


@app.post("/runs/{run_id}/track")
async def track_anyway(run_id: str, body: TrackRequest, request: Request):
    """The agent advises, the student decides: add a role the agent did not propose."""
    agent: Agent = request.app.state.agent
    state = own_run(agent, run_id, request)
    try:
        return await agent.track_anyway(state, body.reminder)
    except (ValueError, TrackerToolError) as err:  # run not finished, nothing extracted, or already tracked
        raise HTTPException(409, str(err)) from err


@app.post("/actions/{action_id}")
async def decide(action_id: str, body: Decision, request: Request):
    agent: Agent = request.app.state.agent
    action = agent.pending.get(action_id)
    if action is None:  # checked before streaming so the browser gets a real 404
        raise HTTPException(404, "No such pending action (already decided, or never existed).")
    own_run(agent, action.run_id, request)  # another browser cannot approve your action
    return sse(agent.decide(action_id, body.approved), agent, action.run_id)


@app.get("/knowledge")
async def knowledge(request: Request):
    """What the notes box shows: every note file (editable in the browser), and the notes the agent
    wrote after approved adds (read-only: they live in the database and belong to the tracker)."""
    files = [{"path": p, "markdown": t} for p, t in read_files().items()]
    try:
        saved = (await request.app.state.agent.tracker.call("notes_list", {"owner": browser_id(request)})).get("notes", [])
    except Exception:
        saved = []
    return {"files": files,
            "saved_notes": [{"id": n["id"], "company": n["company"], "markdown": n["markdown"]} for n in saved]}


# The agent's saved notes are its memory; the student can correct or remove them. Owner-checked in the MCP
# tools, so a browser can only change its own notes (anyone else's id is answered as "not found").

@app.put("/notes/{note_id}")
async def edit_note(note_id: int, body: NoteEdit, request: Request):
    if len(body.markdown) > MAX_NOTE_CHARS:
        raise HTTPException(413, f"Note too long (limit {MAX_NOTE_CHARS} characters).")
    if not body.markdown.strip():
        raise HTTPException(422, "A note cannot be empty. Delete it instead.")
    try:
        return await request.app.state.agent.tracker.call(
            "note_update", {"id": note_id, "markdown": body.markdown, "owner": browser_id(request)})
    except TrackerToolError as err:
        raise HTTPException(404, str(err)) from err


@app.delete("/notes/{note_id}")
async def delete_note(note_id: int, request: Request):
    try:
        return await request.app.state.agent.tracker.call("note_delete", {"id": note_id, "owner": browser_id(request)})
    except TrackerToolError as err:
        raise HTTPException(404, str(err)) from err


@app.get("/tracker")
async def tracker(request: Request):
    return await request.app.state.agent.tracker.call("tracker_list", {"owner": browser_id(request)})
