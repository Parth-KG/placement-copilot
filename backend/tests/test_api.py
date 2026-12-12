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


ECE_STUDENT = {"branch": "ECE", "batch": 2027, "x_percent": 85, "xii_percent": 80, "ug_cgpa": 8.1,
               "active_backlogs": 0}


async def test_run_uses_the_students_own_profile(api):
    """The notice allows IT and CSE only, so the demo (IT) student is eligible and an ECE student is not."""
    r = await api.post("/runs", json={"notice_text": "Acme is hiring", "profile": ECE_STUDENT})
    eligibility = next(e for e in parse_sse(r.text) if e["type"] == "tool_result" and e["tool"] == "check_eligibility")
    assert eligibility["result"]["eligible"] is False
    assert "ECE is not in" in next(x["reason"] for x in eligibility["result"]["rules"] if x["rule"] == "Branch")


async def test_bad_profile_is_refused_before_the_run(api):
    for bad in ({**ECE_STUDENT, "ug_cgpa": 79.4},        # a percentage typed as CGPA
                {**ECE_STUDENT, "xii_percent": 120},
                {**ECE_STUDENT, "phone": "98xxxxxx10"},   # no contact details accepted
                {**ECE_STUDENT, "preferences": ["x" * 500]}):
        r = await api.post("/runs", json={"notice_text": "Acme is hiring", "profile": bad})
        assert r.status_code == 422, bad
    assert main._recent_runs == {} or all(len(v) == 0 for v in main._recent_runs.values())  # no run was counted


async def test_knowledge_lists_the_note_files(api):
    body = (await api.get("/knowledge")).json()
    paths = [f["path"] for f in body["files"]]
    assert "glossary.md" in paths and "companies/brakemont-realty.md" in paths
    assert all(f["markdown"].startswith("#") for f in body["files"]) and body["saved_notes"] == []


async def test_edited_note_is_used_for_that_run_only(api):
    edits = {"glossary.md": "# Acme\n\nAcme pays salaries three months late."}
    r = await api.post("/runs", json={"notice_text": "Acme is hiring", "note_edits": edits})
    found = next(e for e in parse_sse(r.text) if e["type"] == "tool_result" and e["tool"] == "search_knowledge")
    assert found["result"]["results"][0]["source"] == "glossary.md (your edit)"
    # The file on the server is unchanged, so the next visitor does not see the edit.
    files = {f["path"]: f["markdown"] for f in (await api.get("/knowledge")).json()["files"]}
    assert "three months late" not in files["glossary.md"]


async def test_bad_note_edits_are_refused(api):
    assert (await api.post("/runs", json={"notice_text": "Acme", "note_edits": {"../.env": "x"}})).status_code == 422
    assert (await api.post("/runs", json={"notice_text": "Acme", "note_edits": {"new.md": "x"}})).status_code == 422
    big = {"glossary.md": "x" * 20001}
    assert (await api.post("/runs", json={"notice_text": "Acme", "note_edits": big})).status_code == 413


A = {"X-Browser-Id": "aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa"}
B = {"X-Browser-Id": "bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb"}


async def test_each_browser_gets_its_own_tracker(api):
    r = await api.post("/runs", json={"notice_text": "Acme is hiring"}, headers=A)
    action_id = parse_sse(r.text)[-1]["action_id"]
    # Browser B cannot approve A's action, and does not see A's tracker.
    assert (await api.post(f"/actions/{action_id}", json={"approved": True}, headers=B)).status_code == 404
    r = await api.post(f"/actions/{action_id}", json={"approved": True}, headers=A)
    assert parse_sse(r.text)[0]["ok"]
    assert [a["company"] for a in (await api.get("/tracker", headers=A)).json()["applications"]] == ["Acme"]
    assert (await api.get("/tracker", headers=B)).json()["applications"] == []
    assert (await api.get("/tracker")).json()["applications"] == []  # no header: the shared "public" tracker
    assert len((await api.get("/knowledge", headers=A)).json()["saved_notes"]) == 1  # the note saved after the add
    assert (await api.get("/knowledge", headers=B)).json()["saved_notes"] == []


async def test_bad_browser_id_is_refused(api):
    for bad in ("short", "x" * 65, "../../etc", "a b c d e f g h i j"):
        assert (await api.get("/tracker", headers={"X-Browser-Id": bad})).status_code == 422


async def test_student_can_track_a_role_the_agent_did_not_propose(api, tracker):
    """The agent only advises. A -80 role is not proposed, but the student can still add it."""
    from .fakes import FakeClient, reply, tool_call
    from .test_agent import NOTICE_JSON
    low_fit = json.dumps({"score": -80, "must_haves_met": [], "must_haves_missed": ["CTC"],
                          "red_flags": ["24 month bond"], "summary": "Poor fit."})
    main.app.state.agent = Agent(FakeClient(agent_replies=[
        reply(tool_calls=[tool_call("extract_notice", call_id="a")]),
        reply(tool_calls=[tool_call("check_eligibility", call_id="b1"), tool_call("search_knowledge", call_id="b2"),
                          tool_call("research_company", call_id="b3"), tool_call("tracker_conflicts", call_id="b4")]),
        reply(tool_calls=[tool_call("score_fit", call_id="c")]),
        reply("Not recommended: long bond."),
    ], structured_replies=[NOTICE_JSON, low_fit]), tracker)
    events = parse_sse((await api.post("/runs", json={"notice_text": "Acme is hiring"}, headers=A)).text)
    assert events[-1]["type"] == "done" and not any(e["type"] == "approval_required" for e in events)
    run_id = events[0]["run_id"]

    assert (await api.post(f"/runs/{run_id}/track", json={}, headers=B)).status_code == 404  # not B's run
    r = await api.post(f"/runs/{run_id}/track", json={}, headers=A)
    assert r.status_code == 200
    assert "against the agent's advice" in r.json()["application"]["notes"] and "fit score -80" in r.json()["application"]["notes"]
    assert "BEGIN:VCALENDAR" in r.json()["reminder"]["ics"]
    assert (await api.post(f"/runs/{run_id}/track", json={}, headers=A)).status_code == 409  # once only
    assert [a["company"] for a in (await api.get("/tracker", headers=A)).json()["applications"]] == ["Acme"]


async def test_track_anyway_waits_for_the_run_to_finish(api):
    events = parse_sse((await api.post("/runs", json={"notice_text": "Acme is hiring"}, headers=A)).text)
    assert events[-1]["type"] == "approval_required"  # still waiting for the student's approval
    r = await api.post(f"/runs/{events[0]['run_id']}/track", json={}, headers=A)
    assert r.status_code == 409 and "finish" in r.json()["detail"]


async def test_slow_runs_get_keep_alive_comments(api, monkeypatch):
    """A long wait inside the agent sends ": keep-alive" lines, and the events still arrive in order."""
    import asyncio
    monkeypatch.setattr(main, "KEEPALIVE_SECONDS", 0.05)

    async def slow_events():
        yield {"type": "run_started", "run_id": "x"}
        await asyncio.sleep(0.2)
        yield {"type": "done", "status": "done", "summary": "ok"}

    class Dummy:
        runs = {}
    response = main.sse(slow_events(), Dummy(), "x")
    chunks = [c async for c in response.body_iterator]
    text = "".join(c if isinstance(c, str) else c.decode() for c in chunks)
    assert ": keep-alive" in text
    assert [e["type"] for e in parse_sse(text)] == ["run_started", "done"]


async def test_skills_match_comes_with_the_eligibility_result(api):
    student = {**ECE_STUDENT, "branch": "IT", "skills": ["Python", "SQL"]}
    r = await api.post("/runs", json={"notice_text": "Acme is hiring", "profile": student})
    elig = next(e for e in parse_sse(r.text) if e["type"] == "tool_result" and e["tool"] == "check_eligibility")
    assert elig["result"]["skills"] == {"required": [], "matched": [], "missing": []}  # the test notice lists none
    too_many = {**student, "skills": [f"skill {i}" for i in range(31)]}
    assert (await api.post("/runs", json={"notice_text": "Acme", "profile": too_many})).status_code == 422


async def test_student_edits_the_agents_note_and_the_next_run_uses_it(api, tracker):
    saved = await tracker.call("note_save", {"company": "Acme", "markdown": "# Acme\nOld note", "owner": A["X-Browser-Id"]})
    notes = (await api.get("/knowledge", headers=A)).json()["saved_notes"]
    assert notes == [{"id": saved["id"], "company": "Acme", "markdown": "# Acme\nOld note"}]
    assert (await api.put(f"/notes/{saved['id']}", json={"markdown": "# Acme\nPays late"}, headers=B)).status_code == 404
    assert (await api.put(f"/notes/{saved['id']}", json={"markdown": "x" * 20001}, headers=A)).status_code == 413
    assert (await api.put(f"/notes/{saved['id']}", json={"markdown": " "}, headers=A)).status_code == 422
    r = await api.put(f"/notes/{saved['id']}", json={"markdown": "# Acme\nPays salaries late"}, headers=A)
    assert r.status_code == 200 and r.json()["markdown"].endswith("late")
    run = parse_sse((await api.post("/runs", json={"notice_text": "Acme is hiring"}, headers=A)).text)
    found = next(e for e in run if e["type"] == "tool_result" and e["tool"] == "search_knowledge")
    assert any("Pays salaries late" in x["text"] for x in found["result"]["results"])
    assert (await api.delete(f"/notes/{saved['id']}", headers=B)).status_code == 404
    assert (await api.delete(f"/notes/{saved['id']}", headers=A)).json() == {"deleted": True}
    assert (await api.get("/knowledge", headers=A)).json()["saved_notes"] == []
