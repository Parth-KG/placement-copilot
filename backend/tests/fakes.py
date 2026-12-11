"""A fake Groq client so tests run offline, fast and free."""
import json
from types import SimpleNamespace as NS


def tool_call(name: str, args: dict | None = None, call_id: str = "c1"):
    return NS(id=call_id, function=NS(name=name, arguments=json.dumps(args or {})))


def reply(content: str = "", tool_calls=None):
    return NS(choices=[NS(message=NS(content=content, tool_calls=tool_calls))])


class FakeClient:
    """agent_replies: what the agent model returns, in order.
    structured_replies: raw JSON strings returned to structured (response_format) calls."""

    def __init__(self, agent_replies=(), structured_replies=()):
        self.agent_replies = list(agent_replies)
        self.structured_replies = list(structured_replies)
        self.calls = []
        self.chat = NS(completions=NS(create=self._create))

    async def _create(self, **kwargs):
        self.calls.append(kwargs)
        if "response_format" in kwargs:
            item = self.structured_replies.pop(0)
            if isinstance(item, Exception):  # e.g. Groq rejecting output that breaks the schema
                raise item
            return reply(item)
        return self.agent_replies.pop(0)
