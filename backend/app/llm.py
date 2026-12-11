"""Thin wrapper around Groq for structured (JSON schema) calls.

Groq's strict json_schema mode guarantees the shape, but it has rules:
every property must be listed in `required`, every object needs
additionalProperties: false, and optional values are written as a type
array with "null". Pydantic's default schema does not follow those rules,
so to_strict_schema() rewrites it.

Even with strict mode we validate with Pydantic again: if it fails, we retry
once and show the model the validation error, then give up with a clear error.
"""
import json
import os
from typing import Any, Protocol, TypeVar

from pydantic import BaseModel, ValidationError

T = TypeVar("T", bound=BaseModel)


class ChatClient(Protocol):
    """Anything with an async `chat.completions.create` (the OpenAI SDK pointed at Groq). Tests pass a fake."""
    chat: Any


GROQ_BASE_URL = "https://api.groq.com/openai/v1"


def get_client() -> ChatClient:
    """Groq through its OpenAI-compatible endpoint, so Langfuse's OpenAI wrapper can trace it."""
    from .observability import openai_client_class
    AsyncOpenAI = openai_client_class()
    return AsyncOpenAI(api_key=os.environ["GROQ_API_KEY"], base_url=GROQ_BASE_URL, timeout=30, max_retries=2)


# Keys Groq's strict mode may reject. Pydantic still checks formats and ranges afterwards.
DROPPED_KEYS = ("title", "default", "format", "minimum", "maximum")


def to_strict_schema(model: type[BaseModel]) -> dict:
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def fix(node: Any) -> Any:
        if isinstance(node, list):
            return [fix(n) for n in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:  # inline nested models
            return fix(defs[node["$ref"].split("/")[-1]])
        node = {k: fix(v) for k, v in node.items() if k not in DROPPED_KEYS}
        # {"anyOf": [{"type": "number"}, {"type": "null"}]}  ->  {"type": ["number", "null"]}
        if "anyOf" in node and all(set(o) == {"type"} for o in node["anyOf"]):
            node["type"] = [o["type"] for o in node.pop("anyOf")]
        if node.get("type") == "object" and "properties" in node:
            node["required"] = list(node["properties"])
            node["additionalProperties"] = False
        return node

    return fix(schema)


class StructuredOutputError(Exception):
    pass


async def structured_call(client: ChatClient, model_name: str, system: str, user: str,
                    output_model: type[T], max_attempts: int = 2) -> T:
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    last_error = ""
    for _ in range(max_attempts):
        response = await client.chat.completions.create(
            model=model_name,
            messages=messages,
            temperature=0,
            response_format={
                "type": "json_schema",
                "json_schema": {"name": output_model.__name__, "strict": True,
                                "schema": to_strict_schema(output_model)},
            },
        )
        raw = response.choices[0].message.content or ""
        try:
            return output_model.model_validate(json.loads(raw))
        except (json.JSONDecodeError, ValidationError) as err:
            last_error = str(err)
            # Show the model its own output and what was wrong with it, then try once more.
            messages += [
                {"role": "assistant", "content": raw},
                {"role": "user", "content": f"That output was invalid:\n{last_error}\nReturn corrected JSON only."},
            ]
    raise StructuredOutputError(f"{output_model.__name__} failed validation after {max_attempts} tries: {last_error}")
