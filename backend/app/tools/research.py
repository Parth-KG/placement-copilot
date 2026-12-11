"""research_company: web search with Tavily.

Returns short snippets with their URLs so the model (and the UI) can cite
sources. Snippets are web text, so they are untrusted like the notice.
"""
import os
import re

from ..models import ResearchResult, SearchHit

SNIPPET_CHARS = 400


class ResearchUnavailable(Exception):
    pass


async def research_company(company: str, focus: str | None = None, max_results: int = 5) -> ResearchResult:
    key = os.getenv("TAVILY_API_KEY")
    if not key:
        raise ResearchUnavailable("Web research is not configured (no TAVILY_API_KEY).")
    from tavily import AsyncTavilyClient

    query = f'"{company}" India ' + (focus or "company reviews employee bond salary freshers")
    response = await AsyncTavilyClient(api_key=key).search(query, max_results=max_results)
    hits = [SearchHit(title=r.get("title", ""), url=r["url"], snippet=(r.get("content") or "")[:SNIPPET_CHARS])
            for r in response.get("results", []) if mentions(company, f"{r.get('title', '')} {r.get('content', '')}")]
    return ResearchResult(query=query, hits=hits)


GENERIC = {"labs", "lab", "systems", "technologies", "technology", "tech", "solutions", "software", "services",
           "india", "pvt", "private", "ltd", "limited", "inc", "llp", "group", "realty", "consulting", "global"}


# Words that make a different company out of the same name: "Velmora Consulting" is not "Velmora Systems".
# Legal words (pvt, ltd...) and "india" are left out on purpose: "Velmora Pvt Ltd" could still be ours.
OTHER_FIRM = (GENERIC - {"pvt", "private", "ltd", "limited", "inc", "llp", "india"}) | {
    "exports", "properties", "industries", "enterprises", "ventures", "infotech", "foods", "traders", "pharma",
    "motors", "finance", "capital", "holdings", "media", "retail", "healthcare", "infra", "associates",
    "international", "overseas", "corporation", "corp", "constructions", "agency",
    # seen live: "VELMORA PROPERTY GROUP LTD" for "Velmora Systems"
    "property", "estate", "estates", "builders", "developers", "homes", "housing", "trading", "logistics",
    "textiles", "garments", "jewellers", "hotels", "hospitality", "travels", "education", "academy", "institute",
    "clinic", "hospital", "studio", "studios", "designs", "marketing", "advisors", "advisory", "partners",
    "investments", "securities", "insurance", "energy", "power", "solar", "chemicals", "metals", "steel",
    "plastics", "packaging", "automobiles", "auto", "electronics", "electricals", "engineering", "projects"}


def mentions(company: str, text: str) -> bool:
    """Keep a web hit only if it names the company. Drops pages about a different firm,
    which search engines return when the exact name has few results.
    Seen live: for "Velmora Systems" the search returned "Velmora Consulting LLP", "VELMORA EXPORTS"
    and "VELMORA PROPERTIES". A hit is kept only if at least one mention of the name is not followed
    by another firm's word."""
    name = re.findall(r"[a-z0-9]+", company.lower())
    words = [w for w in name if w not in GENERIC] or name
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not all(w in tokens for w in words):
        return False
    first = words[0]
    nexts = [tokens[i + 1] if i + 1 < len(tokens) else "" for i, t in enumerate(tokens) if t == first]
    return any(n not in OTHER_FIRM or n in name for n in nexts)
