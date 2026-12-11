"""HTTP layer: SSE format, approval endpoint, limits. Lifespan is skipped; we plug in a test agent."""
import json

import httpx
import pytest

from app import main
from app.agent import Agent

from .test_agent import full_client


def parse_sse(text: str) -> list[dict]:
    return [json.loads(line[6:]) for line in text.splitlines() if line.startswith("data: ")]


@pytest.fixture
async def api(tracker):
    main.app.state.agent = Agent(full_client(), tracker)
    main._recent_runs.clear()
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


async def test_run_streams_then_approve(api):
    r = await api.post("/runs", json={"notice_text": "Acme is hiring"})
    assert r.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(r.text)
    assert events[0]["type"] == "run_started" and events[-1]["type"] == "approval_required"

    r = await api.post(f"/actions/{events[-1]['action_id']}", json={"approved": True})
    assert parse_sse(r.text)[0]["ok"]
    assert (await api.get("/tracker")).json()["applications"][0]["company"] == "Acme"


async def test_unknown_action_is_404(api):
    r = await api.post("/actions/nope", json={"approved": True})
    assert r.status_code == 404


async def test_notice_limits(api, monkeypatch):
    assert (await api.post("/runs", json={"notice_text": "   "})).status_code == 422
    monkeypatch.setattr(main, "MAX_NOTICE_CHARS", 10)
    assert (await api.post("/runs", json={"notice_text": "x" * 11})).status_code == 413


async def test_rate_limit(api, monkeypatch):
    monkeypatch.setattr(main, "RUNS_PER_HOUR", 0)
    assert (await api.post("/runs", json={"notice_text": "Acme"})).status_code == 429
