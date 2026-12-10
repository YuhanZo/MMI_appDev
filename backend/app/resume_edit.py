"""The AI editor on the Resume Studio's editor page: changes the Typst draft as told.

It is a different role from the AI Mentor (which reviews the resume in use and never
changes it): the editor doesn't ask or comment, it carries out the student's instruction.
Aivana returns edits as {find, replace}; each must find text that is in the draft exactly
once, or it is dropped. The browser then compiles the result, and the student accepts or
rejects it. With AIVANA_MODE=mock, "change X to Y" instructions are carried out directly.
"""

import json
import re
from dataclasses import dataclass

from app import aivana
from app.config import settings

MAX_EDITS = 10
MAX_REPLACE_CHARS = 2_000

RULES = """You are a resume editor. The student's resume is written in Typst markup; they
see only the finished page. Carry out their instruction by editing the Typst source.

Rules, in order of importance:
1. Do what the instruction says, and nothing else. Don't ask questions, don't comment,
   don't improve other parts.
2. Never invent facts. Use only what the resume says and what the student tells you in the
   instruction (their name, school, GPA, a job, a number). If a change needs a fact you
   don't have, put [number] or [detail] where it goes.
3. Reply with JSON only: {"edits": [{"find": "...", "replace": "..."}]}
   "find" is copied exactly, character for character, from the Typst source, and long
   enough to appear there only once. Keep each edit small: one line or bullet.
4. Keep the Typst valid. Leave the markup around the words as it is (#, *, _, [ ], quotes,
   list dashes). Inside a quoted string, escape " as \\". To add a bullet, copy the form of
   the bullets next to it.
5. At most 10 edits. If the instruction can't be carried out on this resume, reply
   {"edits": []}."""


@dataclass
class Edit:
    find: str
    replace: str


def apply_edits(source: str, edits: list[Edit]) -> tuple[str, list[Edit]]:
    """Applies, in order, each edit whose text is in the source exactly once; the others are
    dropped. Returns the new source and the edits that were applied."""
    applied = []
    for edit in edits[:MAX_EDITS]:
        if not edit.find or edit.find == edit.replace or len(edit.replace) > MAX_REPLACE_CHARS:
            continue
        if source.count(edit.find) != 1:
            continue
        source = source.replace(edit.find, edit.replace, 1)
        applied.append(edit)
    return source, applied


def _json_object(text: str) -> object:
    match = re.search(r"\{.*\}", text, re.DOTALL)  # models often wrap JSON in ``` fences
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except ValueError:
        return None


def _mock_edits(instruction: str) -> list[Edit]:
    match = re.search(r"change\s+(.+?)\s+to\s+(.+?)[.!]?\s*$", instruction, re.IGNORECASE | re.DOTALL)
    return [Edit(match[1].strip("\"' "), match[2].strip("\"' "))] if match else []


def ai_edits(source: str, instruction: str) -> list[Edit]:
    """The editor's edits for the instruction (unchecked: apply_edits keeps those that fit)."""
    if settings.aivana_mode != "live":
        return _mock_edits(instruction)
    prompt = f"The Typst source:\n<<<\n{source}\n>>>\n\nThe student's instruction:\n<<<\n{instruction}\n>>>"
    response = aivana.generate(prompt, system=RULES)
    raw = _json_object(str(response.get("answer") or ""))
    items = raw.get("edits") if isinstance(raw, dict) else None
    if not isinstance(items, list):
        raise aivana.AivanaError("Aivana didn't return edits", code="bad_output", request_id=response.get("request_id"))
    return [
        Edit(item["find"], item["replace"])
        for item in items
        if isinstance(item, dict) and isinstance(item.get("find"), str) and isinstance(item.get("replace"), str)
    ]
