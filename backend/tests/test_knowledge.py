from app.knowledge import bm25, load_files, split_markdown
from app.tools.research import mentions


def test_split_keeps_title_on_every_section():
    chunks = split_markdown("# Acme\nintro\n## Bond\n24 months\n## Rounds\nDSA", "acme.md")
    assert [c.heading for c in chunks] == ["Acme", "Acme / Bond", "Acme / Rounds"]


def test_bm25_ranks_the_right_section_first():
    chunks = load_files()
    top, score = bm25("CGPA conversion cut-off", chunks, k=1)[0]
    assert top.source == "placement-policy.md" and "CGPA" in top.heading and score > 0


def test_no_match_returns_nothing():
    assert bm25("zzzz qqqq", load_files()) == []


def test_research_drops_pages_about_other_companies():
    assert mentions("Quillfern Labs", "Working at Quillfern Labs: reviews")
    assert not mentions("Quillfern Labs", "QuillBot salary reviews on Glassdoor")
