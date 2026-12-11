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


def test_research_drops_a_different_firm_with_the_same_name():
    """Seen live on the Prompt injection sample: three other "Velmora" firms were shown as research."""
    assert not mentions("Velmora Systems", "Velmora Consulting Llp - 2026 Company Profile")
    assert not mentions("Velmora Systems", "VELMORA EXPORTS PRIVATE LIMITED - 2026 Company Profile")
    assert not mentions("Velmora Systems", "VELMORA PROPERTIES (OPC) PRIVATE LIMITED")
    assert not mentions("Velmora Systems", "VELMORA PROPERTY GROUP LTD people - GOV.UK")
    assert mentions("Velmora Systems", "Velmora Systems Pvt Ltd: data analytics consultancy")
    assert mentions("Crazibrain Solutions Pvt. Ltd.", "Crazibrain is hiring freshers in Noida")  # short name still ok
    assert mentions("Nebula9.ai", "Nebula9.ai is an enterprise AI company")
