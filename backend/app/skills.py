"""Skill matching, in plain code like eligibility.

The notice lists the skills a role asks for (extracted by the model); the student's
profile lists theirs. Matching is deterministic: the same answer every time, and a
list of what matched and what is missing that the UI can show. The scorer gets the
result as a fact and only decides how much it matters.

It is information, not a rule: a missing skill never makes a student ineligible.
"""
import re

from .models import SkillMatch

# Different spellings of the same skill. Keys and values are already normalised.
ALIASES = {
    "js": "javascript",
    "ts": "typescript",
    "ml": "machine learning",
    "ai ml": "machine learning",
    "dl": "deep learning",
    "nlp": "natural language processing",
    "llm": "large language model",
    "genai": "generative ai",
    "gen ai": "generative ai",
    "postgres": "postgresql",
    "mysql": "sql",
    "dsa": "data structure and algorithm",
    "data structures and algorithms": "data structure and algorithm",
    "oop": "object oriented programming",
    "oops": "object oriented programming",
    "rest": "rest api",
    "restful api": "rest api",
    "ms excel": "excel",
    "microsoft excel": "excel",
    "reactjs": "react",
    "react js": "react",
    "nodejs": "node",
    "node js": "node",
    "github": "git",
    "k8s": "kubernetes",
    "aws cloud": "aws",
}


def normalise(skill: str) -> str:
    """Lowercase, keep letters, digits, + and #, drop a plural s, then apply an alias."""
    words = re.findall(r"[a-z0-9+#]+", skill.lower().replace(".", ""))
    words = [w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w for w in words]
    key = " ".join(words)
    return ALIASES.get(key, key)


def _covers(have: str, need: str) -> bool:
    """Same skill, or one names the other as whole words ("Python" covers "Python programming")."""
    if not have or not need:
        return False
    return have == need or re.search(rf"\b{re.escape(have)}\b", need) is not None \
        or re.search(rf"\b{re.escape(need)}\b", have) is not None


def match_skills(required: list[str], have: list[str]) -> SkillMatch:
    mine = [normalise(s) for s in have]
    matched, missing = [], []
    for skill in required:
        need = normalise(skill)
        (matched if any(_covers(h, need) for h in mine) else missing).append(skill)
    return SkillMatch(required=list(required), matched=matched, missing=missing)
