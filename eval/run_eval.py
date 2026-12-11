"""Golden-set eval for extract_notice.

Runs the real extractor (Groq) on real placement notices and compares each field
with an answer key that a person checked. Prints a table and writes eval/results.md.

The notices themselves are private (eval/notices/ is gitignored): they are real
college emails. Only this script and the results (scores, no notice text) are committed.

Run from the repo root, with GROQ_API_KEY in .env:
    backend/.venv/bin/python eval/run_eval.py            # 3 runs per notice
    backend/.venv/bin/python eval/run_eval.py --runs 1   # quicker
"""
import argparse
import asyncio
import json
import re
import statistics
import sys
import time
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from dotenv import load_dotenv  # noqa: E402

from app.eligibility import check_eligibility, normalise_branch  # noqa: E402
from app.models import NoticeDetails  # noqa: E402
from app.profile import DEMO_PROFILE  # noqa: E402

NOTICES = ROOT / "eval" / "notices" / "Placement_Notice_Test_Set.md"
RESULTS = ROOT / "eval" / "results.md"

# Fields where the notice itself is ambiguous: any of these answers also counts as right.
# Keyed by notice number. Reasons are in the answer key's Notes.
ALSO_OK = {
    3: {"allowed_branches": [["CSE", "IT", "ISE", "ECE", "EEE", "TC"]]},  # "all allied branches of CSE" left out
    4: {"registration_deadline": ["2026-12-03"], "bond_months": [20]},     # "before 3 December"; 6 to 8 month internship + 1 year
    5: {"registration_deadline": ["2026-12-06"]},                          # "before 6th Dec"
    7: {"stipend_per_month": [12000]},                                     # two internship options
    9: {"test_dates": [["2026-12-10"]]},                                   # 15 Dec may belong to another company's message
}

GROUPS = {
    "Money": ["ctc_lpa_min", "ctc_lpa_max", "stipend_per_month"],
    "Bond": ["bond_months"],
    "Dates": ["registration_deadline", "test_dates"],
    "Cut-offs": ["min_x_percent", "min_xii_percent", "min_ug_percent", "min_ug_cgpa",
                 "min_percent_throughout", "max_active_backlogs"],
    "Who can apply": ["allowed_branches", "allowed_batches"],
    "Other": ["company", "work_mode", "links"],
}
ELIGIBILITY_FIELDS = set(GROUPS["Cut-offs"]) | set(GROUPS["Who can apply"])


# ---------- Reading the answer key ----------

def load_notices(path: Path) -> list[dict]:
    """Split the markdown into notices: number, title, exact text, answer JSON."""
    md = path.read_text(encoding="utf-8")
    parts = re.split(r"^## Notice (\d+): (.+)$", md, flags=re.M)
    notices = []
    for i in range(1, len(parts), 3):
        number, title, body = int(parts[i]), parts[i + 1].strip(), parts[i + 2]
        text = re.search(r"### Text\n~~~\n(.*?)\n~~~\n", body, flags=re.S).group(1)
        answers = re.search(r"### Answers\n~~~json\n(.*?)\n~~~", body, flags=re.S).group(1)
        notices.append({"n": number, "title": title, "text": text, "expected": json.loads(answers)})
    return notices


# ---------- Comparing one field ----------

def get(d: dict, field: str):
    return d["eligibility"][field] if field in d["eligibility"] else d[field]


def company_key(name: str) -> str:
    words = re.findall(r"[a-z0-9]+", name.lower())
    drop = {"pvt", "private", "ltd", "limited", "llp", "solutions", "technology", "technologies", "tech", "the"}
    return " ".join(w for w in words if w not in drop)


def deadline_text(value, with_time: bool) -> str | None:
    if value is None:
        return None
    value = datetime.fromisoformat(value) if isinstance(value, str) else value
    return value.strftime("%Y-%m-%dT%H:%M") if with_time else value.date().isoformat()


def same(field: str, expected, got) -> bool:
    if field == "company":
        a, b = company_key(expected), company_key(got)
        return a == b or a in b or b in a
    if field == "registration_deadline":
        with_time = isinstance(expected, str) and "T" in expected
        return deadline_text(expected, with_time) == deadline_text(got, with_time)
    if field == "test_dates":
        return {str(d) for d in expected} == {d.isoformat() if isinstance(d, date) else str(d) for d in got}
    if field == "allowed_branches":
        return {normalise_branch(b) for b in expected} == {normalise_branch(b) for b in got}
    if field == "allowed_batches":
        return set(expected) == set(got)
    if field == "links":
        return {u.rstrip("/") for u in expected} == {u.rstrip("/") for u in got}
    if field == "work_mode":
        return (expected or "").strip().lower() == (got or "").strip().lower()
    if expected is None or got is None:  # numbers
        return expected is None and got is None
    return abs(float(expected) - float(got)) < 0.01


def is_empty(value) -> bool:
    return value is None or value == []


def score(number: int, expected: dict, got: NoticeDetails) -> dict:
    got_d = got.model_dump(mode="python")
    fields = {}
    for field in (f for group in GROUPS.values() for f in group):
        exp, val = get(expected, field), get(got_d, field)
        options = [exp] + ALSO_OK.get(number, {}).get(field, [])
        ok = any(same(field, o, val) for o in options)
        invented = not ok and is_empty(exp) and not is_empty(val)  # notice says nothing, model filled it in
        fields[field] = {"ok": ok, "expected": exp, "got": val, "invented": invented}
    verdict_key = check_eligibility(NoticeDetails.model_validate(expected), DEMO_PROFILE).eligible
    verdict_model = check_eligibility(got, DEMO_PROFILE).eligible
    return {"fields": fields, "verdict_ok": verdict_key == verdict_model,
            "verdict_key": verdict_key, "verdict_model": verdict_model}


# ---------- Running ----------

async def run(runs: int, only: set[int] | None) -> None:
    load_dotenv(ROOT / ".env")
    from app.llm import get_client
    from app.tools.extract import extract_notice

    notices = [n for n in load_notices(NOTICES) if not only or n["n"] in only]
    client = get_client()
    results = []  # one entry per notice per run
    for notice in notices:
        for r in range(runs):
            for attempt in range(4):
                start = time.perf_counter()
                try:
                    got = await extract_notice(client, notice["text"])
                    result = score(notice["n"], notice["expected"], got)
                except Exception as err:
                    if type(err).__name__ == "RateLimitError" and attempt < 3:
                        # Groq free tier: tokens per minute. Not the model's fault, so wait and try again.
                        print(f"Notice {notice['n']:>2} run {r + 1}: rate limited, waiting 20s")
                        await asyncio.sleep(20)
                        continue
                    result = {"error": f"{type(err).__name__}: {err}"}  # counts as every field wrong
                break
            result.update(n=notice["n"], title=notice["title"], run=r + 1, seconds=time.perf_counter() - start)
            results.append(result)
            mark = "error" if "error" in result else f"{sum(f['ok'] for f in result['fields'].values())}/17"
            print(f"Notice {notice['n']:>2} run {r + 1}: {mark}  ({result['seconds']:.1f}s)")
    report(results, notices, runs)


def pct(hits: int, total: int) -> str:
    return f"{100 * hits / total:.0f}% ({hits}/{total})" if total else "n/a"


def report(results: list[dict], notices: list[dict], runs: int) -> None:
    ok_runs = [r for r in results if "error" not in r]
    errors = len(results) - len(ok_runs)
    all_fields = [f for group in GROUPS.values() for f in group]
    lines = [
        "# Extraction eval",
        "",
        f"{len(notices)} real placement notices from my college (2 to 9 Dec 2026), {runs} run(s) each, "
        f"model `openai/gpt-oss-20b` on Groq. Run on {date.today().isoformat()}.",
        "The notices are private (real college emails), so only the scores are here.",
        "An answer key was drafted with an AI chat, then checked by me against each notice.",
        "",
        "## By field group",
        "",
        "| Group | Correct |",
        "|---|---|",
    ]
    total_hits = total = 0
    for group, fields in GROUPS.items():
        hits = sum(r["fields"][f]["ok"] for r in ok_runs for f in fields)
        count = len(ok_runs) * len(fields) + errors * len(fields)
        total_hits, total = total_hits + hits, total + count
        lines.append(f"| {group} | {pct(hits, count)} |")
    lines.append(f"| **All fields** | **{pct(total_hits, total)}** |")

    verdicts = sum(r["verdict_ok"] for r in ok_runs)
    invented = sum(f["invented"] for r in ok_runs for f in r["fields"].values())
    empty_slots = sum(is_empty(get(n["expected"], f)) for n in notices for f in all_fields) * runs
    seconds = [r["seconds"] for r in results]
    lines += [
        "",
        "## Other checks",
        "",
        f"- Eligibility verdict (fixed rules in code) same as with the answer key: {pct(verdicts, len(results))}",
        f"- Invented values (notice says nothing, model filled one in): {invented} of {empty_slots} empty fields",
        f"- Extractions that failed after the retry: {errors} of {len(results)}",
        f"- Time per extraction: median {statistics.median(seconds):.1f}s, slowest {max(seconds):.1f}s "
        "(Groq free tier allows 8,000 tokens a minute and each notice is about 2,600, so back-to-back calls "
        "wait inside the API client; a single run in the app is faster. Hard rate-limit errors are retried "
        "after 20s and not counted as mistakes)",
        "",
        "## Mistakes",
        "",
        "| Notice | Field | Expected | Got | Runs wrong |",
        "|---|---|---|---|---|",
    ]
    mistakes: dict[tuple, dict] = {}
    for r in ok_runs:
        for field, f in r["fields"].items():
            if not f["ok"]:
                shown = "(link list)" if field == "links" else None
                key = (r["n"], field, shown or show(f["expected"]), shown or show(f["got"]))
                mistakes.setdefault(key, {"count": 0})["count"] += 1
        if not r["verdict_ok"]:
            key = (r["n"], "eligibility verdict", str(r["verdict_key"]), str(r["verdict_model"]))
            mistakes.setdefault(key, {"count": 0})["count"] += 1
    for r in results:
        if "error" in r:
            key = (r["n"], "(whole notice)", "an extraction", r["error"][:80])
            mistakes.setdefault(key, {"count": 0})["count"] += 1
    for (n, field, exp, got), m in sorted(mistakes.items()):
        lines.append(f"| {n} | {field} | {exp} | {got} | {m['count']} of {runs} |")
    if not mistakes:
        lines.append("| none | | | | |")

    RESULTS.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n" + "\n".join(lines))
    print(f"\nWrote {RESULTS.relative_to(ROOT)}")


def show(value) -> str:
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    if isinstance(value, list):
        return ", ".join(show(v) for v in value) or "(empty)"
    if isinstance(value, date):
        return value.isoformat()
    return "null" if value is None else str(value).replace("|", "/")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--runs", type=int, default=3, help="runs per notice (the model is not deterministic)")
    parser.add_argument("--only", type=int, nargs="*", help="notice numbers to run, e.g. --only 4 7")
    args = parser.parse_args()
    asyncio.run(run(args.runs, set(args.only) if args.only else None))
