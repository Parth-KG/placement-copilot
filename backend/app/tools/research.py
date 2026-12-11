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


def mentions(company: str, text: str) -> bool:
    """Keep a web hit only if it names the company. Drops pages about a different firm,
    which search engines return when the exact name has few results."""
    words = [w for w in re.findall(r"[a-z0-9]+", company.lower()) if w not in GENERIC] or company.lower().split()
    text = text.lower()
    return all(re.search(rf"\b{re.escape(w)}\b", text) for w in words)
