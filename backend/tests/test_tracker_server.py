"""The MCP tracker server, called through a real MCP client."""
import pytest

from app.mcp_tracker import TrackerToolError


async def test_tools_are_listed(tracker):
    names = {t.name for t in (await tracker.client.list_tools()).tools}
    assert names == {"tracker_add", "tracker_list", "tracker_conflicts", "reminder_create", "note_save", "notes_list",
                     "note_update", "note_delete"}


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


async def test_each_owner_has_their_own_tracker(tracker):
    """Visitors of the public app must not see each other's rows, clashes, duplicates or notes."""
    await tracker.call("tracker_add", {"company": "Acme", "role": "SDE", "test_dates": ["2026-12-14"], "owner": "browser-a"})
    assert (await tracker.call("tracker_list", {"owner": "browser-b"}))["applications"] == []
    assert (await tracker.call("tracker_conflicts", {"dates": ["2026-12-14"], "company": "Acme",
                                                     "owner": "browser-b"})) == {"conflicts": [], "already_tracked": []}
    await tracker.call("tracker_add", {"company": "Acme", "role": "SDE", "owner": "browser-b"})  # not a duplicate for B
    await tracker.call("note_save", {"company": "Acme", "markdown": "# Acme", "owner": "browser-a"})
    assert (await tracker.call("notes_list", {"owner": "browser-b"}))["notes"] == []
    assert len((await tracker.call("notes_list", {"owner": "browser-a"}))["notes"]) == 1


def test_old_tables_get_the_owner_column(tmp_path):
    """Tables created before owners existed (the live Neon database) are migrated on startup."""
    import sqlalchemy as sa

    from app.tracker_server import build_server
    url = f"sqlite:///{tmp_path / 'old.db'}"
    engine = sa.create_engine(url)
    with engine.begin() as conn:
        conn.execute(sa.text("CREATE TABLE applications (id INTEGER PRIMARY KEY, company VARCHAR(200) NOT NULL, "
                             "role VARCHAR(200) NOT NULL, registration_deadline DATETIME, test_dates JSON NOT NULL, "
                             "status VARCHAR(50) NOT NULL, notes TEXT, created_at DATETIME NOT NULL)"))
        conn.execute(sa.text("INSERT INTO applications VALUES (1, 'Old Co', 'SDE', NULL, '[]', 'interested', NULL, "
                             "'2026-12-01 10:00:00')"))
    build_server(url)
    with engine.connect() as conn:
        assert conn.execute(sa.text("SELECT owner FROM applications")).scalar() == "public"


async def test_owner_can_edit_and_delete_only_their_own_notes(tracker):
    note = await tracker.call("note_save", {"company": "Acme", "markdown": "# Acme\nCTC 6 LPA", "owner": "browser-a"})
    with pytest.raises(TrackerToolError, match="No note"):
        await tracker.call("note_update", {"id": note["id"], "markdown": "# hacked", "owner": "browser-b"})
    with pytest.raises(TrackerToolError, match="No note"):
        await tracker.call("note_delete", {"id": note["id"], "owner": "browser-b"})
    with pytest.raises(TrackerToolError, match="empty"):
        await tracker.call("note_update", {"id": note["id"], "markdown": "  ", "owner": "browser-a"})
    fixed = await tracker.call("note_update", {"id": note["id"], "markdown": "# Acme\nCTC 8 LPA", "owner": "browser-a"})
    assert "8 LPA" in fixed["markdown"]
    assert (await tracker.call("notes_list", {"owner": "browser-a"}))["notes"][0]["markdown"].endswith("8 LPA")
    assert (await tracker.call("note_delete", {"id": note["id"], "owner": "browser-a"})) == {"deleted": True}
    assert (await tracker.call("notes_list", {"owner": "browser-a"}))["notes"] == []
