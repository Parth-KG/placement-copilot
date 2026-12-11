"""research_company: web search with Tavily.

Returns short snippets with their URLs so the model (and the UI) can cite
sources. Snippets are web text, so they are untrusted like the notice.
"""
import os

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
            for r in response.get("results", [])]
    return ResearchResult(query=query, hits=hits)
