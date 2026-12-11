"""Langfuse tracing, switched on only when LANGFUSE_* keys are set.

What gets recorded:
- every LLM call (model, prompt, output, tokens, latency) through Langfuse's
  drop-in OpenAI client, pointed at Groq's OpenAI-compatible endpoint;
- every agent step and every tool call as a span with its input and output.
All traces of one run share session_id = run id, so Langfuse shows a run as one session.
"""
import os
from contextlib import contextmanager, nullcontext

ENABLED = bool(os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"))


def openai_client_class():
    if ENABLED:
        from langfuse.openai import AsyncOpenAI  # same API, but records each call
    else:
        from openai import AsyncOpenAI
    return AsyncOpenAI


@contextmanager
def span(run_id: str, name: str, kind: str = "span", input=None):
    """Yields an object with .update(output=...) (a no-op when tracing is off)."""
    if not ENABLED:
        yield _NoSpan()
        return
    from langfuse import get_client, propagate_attributes
    with propagate_attributes(session_id=run_id, trace_name="placement-agent"):
        with get_client().start_as_current_observation(name=name, as_type=kind, input=input) as obs:
            yield obs


class _NoSpan:
    def update(self, **_):
        pass


def flush():
    if ENABLED:
        from langfuse import get_client
        get_client().flush()


__all__ = ["ENABLED", "openai_client_class", "span", "flush", "nullcontext"]
