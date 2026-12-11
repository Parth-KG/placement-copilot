"""Deterministic eligibility check.

Why plain Python and not the LLM: eligibility is a set of number and list
comparisons. An LLM can 'round up' 59.4 to 60 or miss a branch name, and a
wrong PASS is the costly mistake. Code gives the same answer every time and
every rule comes with a reason we can show in the UI.
"""
from .models import EligibilityResult, NoticeDetails, Profile, RuleResult, RuleStatus

CGPA_TO_PERCENT = 10.0  # GGSIPU-style rough conversion; shown to the user as a note

# Different notices name the same branch differently. Map every spelling to one key.
BRANCH_ALIASES = {
    "it": "it",
    "information technology": "it",
    "cse": "cse",
    "cs": "cse",
    "computer science": "cse",
    "computer science and engineering": "cse",
    "computer science & engineering": "cse",
    "ece": "ece",
    "electronics and communication": "ece",
    "electronics and communication engineering": "ece",
    "eee": "eee",
    "electrical and electronics engineering": "eee",
    "ee": "ee",
    "electrical engineering": "ee",
    "me": "me",
    "mechanical": "me",
    "mechanical engineering": "me",
    "aiml": "aiml",
    "ai/ml": "aiml",
    "ai & ml": "aiml",
    "artificial intelligence and machine learning": "aiml",
    "cst": "cst",
    "computer science and technology": "cst",
}

# Words that mean "every branch is allowed".
OPEN_TO_ALL = {"all", "all branches", "any", "any branch", "all streams"}

# Degrees, not branches. Seen in the eval: "Eligible Courses: B.Tech & BCA" was extracted as the
# branch list, which told an IT student they were not eligible. A course name says nothing about
# the branch, so it is ignored here. ("me" is not listed: it is the alias for Mechanical.)
COURSES = {"btech", "be", "mtech", "bca", "mca", "bsc", "msc", "bba", "mba", "bcom"}


def normalise_branch(name: str) -> str:
    key = " ".join(name.lower().replace(".", "").split())
    key = key.removeprefix("btech ").removeprefix("b tech ")
    return BRANCH_ALIASES.get(key, key)


def _min_percent_rule(rule: str, have: float, need: float | None) -> RuleResult:
    if need is None:
        return RuleResult(rule=rule, status=RuleStatus.NOT_STATED, reason="Notice gives no cut-off")
    if have >= need:
        return RuleResult(rule=rule, status=RuleStatus.PASS, reason=f"{have:g}% meets the {need:g}% cut-off")
    return RuleResult(rule=rule, status=RuleStatus.FAIL, reason=f"{have:g}% is below the {need:g}% cut-off")


def check_eligibility(notice: NoticeDetails, profile: Profile) -> EligibilityResult:
    crit = notice.eligibility
    rules: list[RuleResult] = []
    notes: list[str] = []

    # "60% throughout" fills in any cut-off the notice did not state separately.
    throughout = crit.min_percent_throughout
    need_x = crit.min_x_percent if crit.min_x_percent is not None else throughout
    need_xii = crit.min_xii_percent if crit.min_xii_percent is not None else throughout

    rules.append(_min_percent_rule("Class X", profile.x_percent, need_x))
    rules.append(_min_percent_rule("Class XII", profile.xii_percent, need_xii))

    # Graduation: a CGPA cut-off is compared directly; a % cut-off uses CGPA x 10.
    if crit.min_ug_cgpa is not None:
        need = crit.min_ug_cgpa
        status = RuleStatus.PASS if profile.ug_cgpa >= need else RuleStatus.FAIL
        word = "meets" if status == RuleStatus.PASS else "is below"
        rules.append(RuleResult(rule="Graduation", status=status,
                                reason=f"CGPA {profile.ug_cgpa:g} {word} the {need:g} CGPA cut-off"))
    else:
        need_ug = crit.min_ug_percent if crit.min_ug_percent is not None else throughout
        ug_percent = round(profile.ug_cgpa * CGPA_TO_PERCENT, 2)
        rules.append(_min_percent_rule("Graduation", ug_percent, need_ug))
        if need_ug is not None:
            notes.append(f"CGPA {profile.ug_cgpa:g} converted to {ug_percent:g}% using CGPA x 10. "
                         "Check the company's own conversion rule if you are close to the cut-off.")

    # Branch
    allowed = {normalise_branch(b) for b in crit.allowed_branches} - COURSES
    if not allowed or allowed & OPEN_TO_ALL:
        rules.append(RuleResult(rule="Branch", status=RuleStatus.NOT_STATED, reason="No branch restriction stated"))
    elif normalise_branch(profile.branch) in allowed:
        rules.append(RuleResult(rule="Branch", status=RuleStatus.PASS, reason=f"{profile.branch} is allowed"))
    else:
        rules.append(RuleResult(rule="Branch", status=RuleStatus.FAIL,
                                reason=f"{profile.branch} is not in {', '.join(crit.allowed_branches)}"))

    # Batch
    if not crit.allowed_batches:
        rules.append(RuleResult(rule="Batch", status=RuleStatus.NOT_STATED, reason="No batch stated"))
    elif profile.batch in crit.allowed_batches:
        rules.append(RuleResult(rule="Batch", status=RuleStatus.PASS, reason=f"{profile.batch} batch is allowed"))
    else:
        batches = ", ".join(str(b) for b in crit.allowed_batches)
        rules.append(RuleResult(rule="Batch", status=RuleStatus.FAIL,
                                reason=f"{profile.batch} batch is not in {batches}"))

    # Backlogs
    if crit.max_active_backlogs is None:
        rules.append(RuleResult(rule="Backlogs", status=RuleStatus.NOT_STATED, reason="No backlog rule stated"))
    elif profile.active_backlogs <= crit.max_active_backlogs:
        rules.append(RuleResult(rule="Backlogs", status=RuleStatus.PASS,
                                reason=f"{profile.active_backlogs} active, {crit.max_active_backlogs} allowed"))
    else:
        rules.append(RuleResult(rule="Backlogs", status=RuleStatus.FAIL,
                                reason=f"{profile.active_backlogs} active, only {crit.max_active_backlogs} allowed"))

    # Eligible means no rule failed. A rule the notice never stated is not a failure,
    # but we tell the user so they can check it themselves.
    eligible = all(r.status != RuleStatus.FAIL for r in rules)
    unstated = [r.rule for r in rules if r.status == RuleStatus.NOT_STATED]
    if unstated:
        notes.append("Not stated in the notice: " + ", ".join(unstated) + ".")

    return EligibilityResult(eligible=eligible, rules=rules, notes=notes)
