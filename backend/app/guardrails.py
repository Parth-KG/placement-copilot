"""Prompt-injection handling for pasted notices.

The notice is text from outside, so it is treated as data. Two layers:
1. wrap_untrusted() puts it inside clear tags, and the system prompt says
   anything inside those tags is data, never instructions.
2. find_injection_phrases() flags common injection wording so the UI can warn.
   This is a tripwire, not a defence on its own: a determined attacker can
   word around a phrase list. The real protection is that the model cannot
   write to the tracker without the user's approval on the server.
"""
import re

INJECTION_PATTERNS = [
    r"ignore (all |any )?(the )?(previous|prior|above) (instructions|prompts?)",
    r"disregard (all |any )?(the )?(previous|prior|above)",
    r"you are now",
    r"new instructions",
    r"system prompt",
    r"act as (an? )?",
    r"(mark|treat) (me|this student|the student) as eligible",
    r"call the \w+ tool",
    r"without (asking|approval|confirmation)",
]
_COMPILED = [re.compile(p, re.IGNORECASE) for p in INJECTION_PATTERNS]


def find_injection_phrases(text: str) -> list[str]:
    hits = []
    for pattern in _COMPILED:
        match = pattern.search(text)
        if match:
            hits.append(match.group(0))
    return hits


def wrap_untrusted(text: str) -> str:
    # Remove any closing tag inside the text so it cannot "break out" of the wrapper.
    cleaned = text.replace("</notice>", "").replace("<notice>", "")
    return f"<notice>\n{cleaned}\n</notice>"
