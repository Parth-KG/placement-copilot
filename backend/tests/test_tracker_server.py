"""The MCP tracker server, called through a real MCP client."""
import pytest

from app.mcp_tracker import TrackerToolError


async def test_tools_are_listed(tracker):
    names = {t.name for t in (await tracker.client.list_tools()).tools}
    assert names == {"tracker_add", "tracker_list", "tracker_conflicts", "reminder_create", "note_save", "notes_list"}


async def test_add_then_list(tracker):
    added = await tracker.call("tracker_add", {"company": "Acme", "role": "SDE", "test_dates": ["2026-12-14"]})
    assert added["id"] == 1 and added["status"] == "interested"
    listed = await tracker.call("tracker_list", {})
    assert [a["company"] for a in listed["applications"]] == ["Acme"]


async def test_conflicts_same_and_adjacent_day(tracker):
    await tracker.call("tracker_add", {"company": "Acme", "role": "SDE", "test_dates": ["2026-12-14"]})
    found = (await tracker.call("tracker_conflicts", {"dates": ["2026-12-14", "2026-12-15", "2026-12-20"]}))
    kinds = sorted(c["kind"] for c in found["conflicts"])
    assert kinds == ["next/previous day", "same day"]


async def test_reminder_returns_ics(tracker):
    r = await tracker.call("reminder_create", {"title": "Register for Acme", "due_at": "2026-12-12T23:59:00"})
    assert "BEGIN:VCALENDAR" in r["ics"] and "DTSTART:20261212T235900" in r["ics"]


async def test_bad_arguments_become_an_error(tracker):
    with pytest.raises(TrackerToolError):
        await tracker.call("tracker_add", {"company": "Acme"})  # role missing


async def test_duplicate_add_is_refused(tracker):
    await tracker.call("tracker_add", {"company": "Acme", "role": "SDE"})
    with pytest.raises(TrackerToolError, match="Already tracked"):
        await tracker.call("tracker_add", {"company": "acme ", "role": "sde"})
