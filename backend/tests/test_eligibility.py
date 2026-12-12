from app.eligibility import check_eligibility, normalise_branch
from app.models import RuleStatus

from .conftest import make_notice


def status(result, rule):
    return next(r.status for r in result.rules if r.rule == rule)


def test_open_notice_is_eligible_with_everything_not_stated(profile):
    result = check_eligibility(make_notice(), profile)
    assert result.eligible
    assert all(r.status == RuleStatus.NOT_STATED for r in result.rules)
    assert any("Not stated" in n for n in result.notes)


def test_cgpa_converted_to_percent(profile):
    # 7.94 x 10 = 79.4%: passes 75%, fails 80%
    assert status(check_eligibility(make_notice(min_ug_percent=75), profile), "Graduation") == RuleStatus.PASS
    result = check_eligibility(make_notice(min_ug_percent=80), profile)
    assert status(result, "Graduation") == RuleStatus.FAIL
    assert not result.eligible
    assert any("CGPA x 10" in n for n in result.notes)


def test_cgpa_cutoff_compared_directly(profile):
    assert status(check_eligibility(make_notice(min_ug_cgpa=7.5), profile), "Graduation") == RuleStatus.PASS
    assert status(check_eligibility(make_notice(min_ug_cgpa=8.0), profile), "Graduation") == RuleStatus.FAIL


def test_exact_cutoff_passes(profile):
    assert status(check_eligibility(make_notice(min_xii_percent=77), profile), "Class XII") == RuleStatus.PASS


def test_throughout_applies_to_all_three(profile):
    # X 92, XII 77, UG 79.4: 78% throughout fails only XII
    result = check_eligibility(make_notice(min_percent_throughout=78), profile)
    assert status(result, "Class X") == RuleStatus.PASS
    assert status(result, "Class XII") == RuleStatus.FAIL
    assert status(result, "Graduation") == RuleStatus.PASS
    assert not result.eligible


def test_specific_cutoff_beats_throughout(profile):
    result = check_eligibility(make_notice(min_percent_throughout=78, min_xii_percent=70), profile)
    assert status(result, "Class XII") == RuleStatus.PASS


def test_branch_aliases(profile):
    assert normalise_branch("B.Tech Information Technology") == "it"
    assert normalise_branch("CSE") == normalise_branch("Computer Science and Engineering")
    assert status(check_eligibility(make_notice(allowed_branches=["CSE", "IT"]), profile), "Branch") == RuleStatus.PASS
    assert status(check_eligibility(make_notice(allowed_branches=["ECE", "EEE"]), profile), "Branch") == RuleStatus.FAIL
    assert status(check_eligibility(make_notice(allowed_branches=["All branches"]), profile), "Branch") \
        == RuleStatus.NOT_STATED


def test_batch_and_backlogs(profile):
    result = check_eligibility(make_notice(allowed_batches=[2026], max_active_backlogs=0), profile)
    assert status(result, "Batch") == RuleStatus.FAIL
    assert status(result, "Backlogs") == RuleStatus.PASS


def test_course_names_are_not_branches(profile):
    """Seen in the eval (Notice 10): "Eligible Courses: B.Tech & BCA" came back as allowed_branches,
    and an IT student was told they were not eligible."""
    result = check_eligibility(make_notice(allowed_branches=["B.Tech", "BCA"]), profile)
    assert result.eligible
    assert next(r for r in result.rules if r.rule == "Branch").status == RuleStatus.NOT_STATED
    # A real branch list still applies when a course is mixed in.
    result = check_eligibility(make_notice(allowed_branches=["B.Tech", "ECE"]), profile)
    assert not result.eligible


def test_skills_are_matched_in_code():
    from app.skills import match_skills
    m = match_skills(["Python programming", "REST APIs", "SQL", "Django", "ML"],
                     ["Python", "FastAPI", "rest api", "MySQL", "Machine learning"])
    assert m.matched == ["Python programming", "REST APIs", "SQL", "ML"] and m.missing == ["Django"]
    assert match_skills(["Java"], ["JavaScript"]).missing == ["Java"]  # not a substring match
    assert match_skills([], ["Python"]).required == []


def test_missing_skills_never_change_eligibility(profile):
    result = check_eligibility(make_notice(), profile.model_copy(update={"skills": []}))
    assert result.eligible
