"""Demo profile used by the public app. Marks and branch only, no contact details."""
from .models import Profile

DEMO_PROFILE = Profile(
    name="Demo student",
    branch="Information Technology",
    batch=2027,
    x_percent=92,
    xii_percent=77,
    ug_cgpa=7.94,
    active_backlogs=0,
    preferences=["software or ML engineering role", "Delhi NCR or remote", "CTC of at least 6 LPA"],
    dealbreakers=["service bond longer than 12 months", "pure sales or business development role",
                  "unpaid training period"],
    skills=["Python", "FastAPI", "SQL", "React", "TypeScript", "Machine learning", "Git"],
)
