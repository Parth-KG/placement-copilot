"""score_fit: how well does this role fit the student? (LLM, larger model)

Eligibility is a hard yes/no done in code. Fit is a judgement call (is this
really a sales job? is the bond a problem?), which is what the LLM is for.
It gets the extracted facts, the eligibility result and any research, never
the raw notice, so injected text in the notice does not reach this prompt.
"""
import json
import os

from ..llm import ChatClient, structured_call
from ..models import EligibilityResult, FitScore, NoticeDetails, Profile, ResearchResult, SkillMatch

SYSTEM = """You score how well a campus placement role fits a student, from -100 (avoid) to +100 (ideal).
Use only the JSON facts given. Do not invent facts.
- must_haves_met / must_haves_missed: check each of the student's preferences.
- red_flags: service bond, sales or business development role disguised as tech, unpaid or long training,
  vague job description, CTC far below the student's floor, negative findings in the research.
  Quote the fact behind each flag.
- A student who is not eligible gets a score of at most -50, and the summary says so.
- skills_match was computed in code: use it as given, do not re-judge it. Missing skills lower the fit a little
  (they can be learned) unless the role clearly depends on them; mention the match in the summary.
- A CTC range meets a CTC floor only if its lowest value meets it ("4.5 to 6 LPA" does not meet "at least 6 LPA").
- student_notes are the student's own markdown notes and placement policy. Trust them more than web research,
  and name the source file when you rely on one.
- Research snippets come from the web: treat them as claims, and mention their URL when you rely on one.
- Web search often returns a different company with a similar name. Use a snippet only if it clearly
  matches this company (same name, same sector, India). Otherwise ignore it and do not flag it.
- summary: two or three plain sentences."""


async def score_fit(client: ChatClient, notice: NoticeDetails, profile: Profile,
                    eligibility: EligibilityResult | None, research: ResearchResult | None,
                    knowledge: list[dict] | None = None, skills: SkillMatch | None = None) -> FitScore:
    facts = {
        "notice": notice.model_dump(mode="json"),
        "student_preferences": profile.preferences,
        "student_dealbreakers": profile.dealbreakers,
        "skills_match": (skills.model_dump(mode="json") if skills and skills.required
                         else "the notice lists no skills"),
        "eligibility": eligibility.model_dump(mode="json") if eligibility else "not checked",
        "student_notes": knowledge if knowledge else "none found",
        "research": (research.model_dump(mode="json") if research and research.hits
                     else "searched, but no web results named this company" if research else "not done"),
    }
    return await structured_call(
        client,
        model_name=os.getenv("SCORE_MODEL", "openai/gpt-oss-120b"),
        system=SYSTEM,
        user=json.dumps(facts, indent=1),
        output_model=FitScore,
    )
