import inspect

import pytest

from app.mcp_tracker import connect_tracker
from app.models import EligibilityCriteria, NoticeDetails
from app.profile import DEMO_PROFILE
from app.tracker_server import build_server


def make_notice(**crit) -> NoticeDetails:
    base = dict(min_x_percent=None, min_xii_percent=None, min_ug_percent=None, min_ug_cgpa=None,
                min_percent_throughout=None, allowed_branches=[], allowed_batches=[], max_active_backlogs=None)
    base.update(crit)
    return NoticeDetails(
        company="Acme", roles=["SDE"], ctc_lpa_min=6.0, ctc_lpa_max=6.0, stipend_per_month=None,
        bond_months=None, bond_text=None, locations=["Noida"], work_mode="onsite",
        eligibility=EligibilityCriteria(**base), registration_deadline="2026-12-12T23:59:00",
        test_dates=["2026-12-14"], rounds=["Online test", "Interview"], links=[],
    )


@pytest.fixture
def profile():
    return DEMO_PROFILE


@pytest.fixture
def tracker_server(tmp_path):
    return build_server(f"sqlite:///{tmp_path / 'tracker.db'}")


@pytest.fixture
async def tracker(tracker_server):
    # Real MCP client and server, connected in-process.
    async with connect_tracker(tracker_server) as t:
        yield t


# Async tests run on anyio's pytest plugin (it ships with anyio, which mcp already needs).
# It keeps each async fixture's setup and teardown in one task, which the MCP client requires.
@pytest.fixture
def anyio_backend():
    return "asyncio"


def pytest_collection_modifyitems(items):
    for item in items:
        if inspect.iscoroutinefunction(getattr(item, "function", None)):
            item.add_marker(pytest.mark.anyio)
