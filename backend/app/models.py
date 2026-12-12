"""Data shapes for the whole app.

Every tool takes and returns one of these models, so bad data fails loudly
at the boundary instead of somewhere deep in the agent loop.

Rule for notice fields: if the notice does not say it, the value is None.
The extractor must never guess.
"""
from datetime import date, datetime
from enum import Enum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    # Reject unknown keys, so a typo in LLM output is an error, not silent data loss.
    model_config = ConfigDict(extra="forbid")


# ---------- What the extractor pulls out of a notice ----------

class EligibilityCriteria(Strict):
    min_x_percent: float | None = Field(description="Minimum Class X percentage, null if not stated")
    min_xii_percent: float | None = Field(description="Minimum Class XII percentage, null if not stated")
    min_ug_percent: float | None = Field(description="Minimum graduation percentage, null if not stated")
    min_ug_cgpa: float | None = Field(description="Minimum graduation CGPA on a 10 point scale, null if not stated")
    min_percent_throughout: float | None = Field(
        description="Used when the notice says e.g. '60% throughout' (applies to X, XII and UG)"
    )
    allowed_branches: list[str] = Field(description="Branches allowed, empty list if open to all or not stated")
    allowed_batches: list[int] = Field(description="Passing-out years allowed, e.g. [2027], empty if not stated")
    max_active_backlogs: int | None = Field(description="Max active backlogs allowed, null if not stated")


class NoticeDetails(Strict):
    company: str
    roles: list[str]
    ctc_lpa_min: float | None = Field(description="Lowest CTC in lakh per annum, null if not stated")
    ctc_lpa_max: float | None = Field(description="Highest CTC in lakh per annum, null if not stated")
    stipend_per_month: float | None = Field(
        description="Monthly pay before the full CTC starts (internship stipend or probation pay), INR, null if not stated")
    bond_months: int | None = Field(description="Service bond length in months, null if no bond is stated")
    bond_text: str | None = Field(description="The exact bond wording from the notice, null if none")
    locations: list[str]
    work_mode: str | None = Field(description="onsite, hybrid or remote; null if not stated")
    eligibility: EligibilityCriteria
    registration_deadline: datetime | None = Field(description="Deadline to register, ISO 8601, null if not stated")
    test_dates: list[date] = Field(description="Dates of tests or drives, ISO 8601")
    rounds: list[str]
    links: list[str]
    required_skills: list[str] = Field(
        default=[], description="Skills or tools the notice asks for, as written; [] if none are listed in the text")


# ---------- The student ----------

ShortText = Annotated[str, Field(min_length=1, max_length=120)]


class Profile(Strict):
    """The student. Sent by the browser (the profile form) or the demo profile by default.
    Marks and branch only: no phone, email or address, because the app is public and runs are traced.
    The limits are checked by code before a run starts, so a typo like CGPA 79.4 is refused, not used."""
    name: str = Field("Student", max_length=60)
    branch: str = Field(min_length=1, max_length=60)
    batch: int = Field(ge=2000, le=2040)
    x_percent: float = Field(ge=0, le=100)
    xii_percent: float = Field(ge=0, le=100)
    ug_cgpa: float = Field(ge=0, le=10)
    active_backlogs: int = Field(ge=0, le=50)
    preferences: list[ShortText] = Field(default=[], max_length=8)
    dealbreakers: list[ShortText] = Field(default=[], max_length=8)
    skills: list[ShortText] = Field(default=[], max_length=30)


# ---------- Eligibility (computed in plain Python, never by the LLM) ----------

class RuleStatus(str, Enum):
    PASS = "pass"
    FAIL = "fail"
    NOT_STATED = "not_stated"


class RuleResult(Strict):
    rule: str
    status: RuleStatus
    reason: str


class SkillMatch(Strict):
    """Skills the notice asks for, split into the ones the student has and the ones they do not.
    Computed in code (app/skills.py). Information only: it never changes eligibility."""
    required: list[str]
    matched: list[str]
    missing: list[str]


class EligibilityResult(Strict):
    eligible: bool
    rules: list[RuleResult]
    notes: list[str] = []


# ---------- Fit score (LLM, built on Fri 11 Dec) ----------

class FitScore(Strict):
    score: int = Field(ge=-100, le=100)
    must_haves_met: list[str]
    must_haves_missed: list[str]
    red_flags: list[str]
    summary: str


# ---------- Tracker (MCP server, built on Fri 11 Dec) ----------

class TrackerEntry(Strict):
    company: str
    role: str
    registration_deadline: datetime | None
    test_dates: list[date]
    status: str = "interested"
    notes: str | None = None


# ---------- Research (web search) ----------

class SearchHit(Strict):
    title: str
    url: str
    snippet: str


class ResearchResult(Strict):
    query: str
    hits: list[SearchHit]
