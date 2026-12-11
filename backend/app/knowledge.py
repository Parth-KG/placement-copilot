"""Knowledge base: markdown notes the agent searches before it trusts the web.

Two sources, searched together:
1. Curated files in backend/knowledge/ (placement policy, glossary, company notes).
   They ship with the code and are read-only on the server. A visitor can edit them in the
   notes box: the edits stay in their browser and are sent with each run (`overrides`),
   so one visitor's edits never change what anyone else's runs see.
2. Notes the agent saved through the MCP tracker after the student approved an add.
   These live in the database, so they survive restarts on Render.

Search is BM25 over heading-sized chunks. With tens of short files, keyword
search is enough, needs no embedding API, and every score can be explained.
"""
import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "knowledge"
STOPWORDS = set("a an and are as at be by for from has have in is it its of on or the to was were will with".split())


@dataclass
class Chunk:
    source: str   # "companies/acme.md" or "note:Acme"
    heading: str
    text: str


def tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOPWORDS]


def split_markdown(markdown: str, source: str) -> list[Chunk]:
    """One chunk per heading section. The file's title is kept on every chunk, so a
    section like "## Bond" still matches a search for the company name."""
    chunks, title, heading, lines = [], "", "", []

    def flush():
        body = "\n".join(lines).strip()
        if body:
            chunks.append(Chunk(source, " / ".join(h for h in (title, heading) if h), body))

    for line in markdown.splitlines():
        m = re.match(r"^(#{1,3})\s+(.*)", line)
        if m:
            flush()
            lines = []
            if len(m.group(1)) == 1:
                title, heading = m.group(2).strip(), ""
            else:
                heading = m.group(2).strip()
        else:
            lines.append(line)
    flush()
    return chunks


def read_files(directory: Path = KNOWLEDGE_DIR) -> dict[str, str]:
    """Every note file as {relative path: markdown}, e.g. {"companies/acme.md": "# Acme ..."}."""
    if not directory.exists():
        return {}
    return {str(p.relative_to(directory)): p.read_text(encoding="utf-8") for p in sorted(directory.rglob("*.md"))}


def load_files(directory: Path = KNOWLEDGE_DIR, overrides: dict[str, str] | None = None) -> list[Chunk]:
    """Chunks of every note file. An override replaces that file's text for this run only,
    and its source is marked "(your edit)" so the card and the scorer show where it came from."""
    overrides = overrides or {}
    return [c for path, text in read_files(directory).items()
            for c in split_markdown(overrides.get(path, text), f"{path} (your edit)" if path in overrides else path)]


def bm25(query: str, chunks: list[Chunk], k: int = 4, k1: float = 1.5, b: float = 0.75) -> list[tuple[Chunk, float]]:
    """Classic BM25. Returns the top k chunks with a score above zero."""
    docs = [tokens(c.heading + " " + c.text) for c in chunks]
    if not docs:
        return []
    avg_len = sum(map(len, docs)) / len(docs)
    df = Counter(t for d in docs for t in set(d))
    n = len(docs)
    scored = []
    for chunk, doc in zip(chunks, docs):
        tf = Counter(doc)
        score = 0.0
        for term in set(tokens(query)):
            if term not in tf:
                continue
            idf = math.log(1 + (n - df[term] + 0.5) / (df[term] + 0.5))
            score += idf * tf[term] * (k1 + 1) / (tf[term] + k1 * (1 - b + b * len(doc) / avg_len))
        if score > 0:
            scored.append((chunk, round(score, 2)))
    return sorted(scored, key=lambda x: -x[1])[:k]


def company_note(notice, eligibility, fit) -> str:
    """The note saved after an approved add. Facts only, all from server state."""
    ctc = ("not stated" if notice.ctc_lpa_min is None else
           f"{notice.ctc_lpa_min} LPA" if notice.ctc_lpa_min == notice.ctc_lpa_max else
           f"{notice.ctc_lpa_min} to {notice.ctc_lpa_max} LPA")
    lines = [
        f"# {notice.company}",
        "## Notice facts",
        f"- Roles: {', '.join(notice.roles) or 'not stated'}",
        f"- CTC: {ctc}",
        f"- Bond: {notice.bond_text or (f'{notice.bond_months} months' if notice.bond_months else 'none stated')}",
        f"- Locations: {', '.join(notice.locations) or 'not stated'} ({notice.work_mode or 'mode not stated'})",
        f"- Test dates: {', '.join(d.isoformat() for d in notice.test_dates) or 'not stated'}",
        "## My assessment",
        f"- Eligible: {'yes' if eligibility and eligibility.eligible else 'no or not checked'}",
    ]
    if fit:
        lines.append(f"- Fit score: {fit.score}")
        lines += [f"- Red flag: {f}" for f in fit.red_flags]
    return "\n".join(lines)
