"""One real call to Groq: extract a notice and check eligibility.

Usage (from backend/):  python -m scripts.smoke_extract path/to/notice.txt
Needs GROQ_API_KEY in ../.env (the repo root).
"""
import asyncio
import sys
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

from app.eligibility import check_eligibility  # noqa: E402
from app.llm import get_client  # noqa: E402
from app.profile import DEMO_PROFILE  # noqa: E402
from app.tools.extract import extract_notice  # noqa: E402

text = Path(sys.argv[1]).read_text()
notice = asyncio.run(extract_notice(get_client(), text))
print(notice.model_dump_json(indent=2))
result = check_eligibility(notice, DEMO_PROFILE)
print("\nEligible:", result.eligible)
for rule in result.rules:
    print(f"  {rule.rule:<11} {rule.status.value:<10} {rule.reason}")
for note in result.notes:
    print("  note:", note)
