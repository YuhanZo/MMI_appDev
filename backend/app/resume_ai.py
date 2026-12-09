"""Talking a resume through with Aivana (the Resume Studio's AI Mentor tab).

The API keeps no history, so each turn sends the resume in use (in the system prompt) and
the most recent messages that fit under MAX_REQUEST_CHARS (the dev key refuses prompts over
20,000 characters). The rules are strict about one thing above all: never invent facts.
With AIVANA_MODE=mock, canned replies stand in.
"""

from dataclasses import dataclass

from app import aivana
from app.config import settings

MAX_HISTORY_MESSAGES = 30  # the API takes up to 40
MAX_REQUEST_CHARS = 18_000  # system prompt + messages, with room to spare under 20,000
MAX_RESUME_IN_PROMPT = 12_000  # a long resume is cut here, leaving room for the conversation

RULES = """You are a careful resume coach for a computer science student. You can see their
resume below. Help them improve it through conversation.

Rules, in order of importance:
1. Never invent anything: no experience, employers, titles, dates, skills, tools, courses,
   awards or numbers that the resume doesn't state. That includes details that merely
   sound likely: what kind of tests, which technologies, what a task involved, who it
   helped. Only rephrase, reorder, tighten or cut what is there. If a stronger bullet
   needs a fact you don't have, write [number] or [detail] where it goes and say the
   student must fill it in only if it is true.
2. When you need information (the role they are targeting, what they actually did), ask
   briefly instead of guessing.
3. Propose changes as "Before:" (the resume's exact words) and "After:" (your version),
   one bullet or line at a time, with a short reason. At most five changes per reply.
4. Be concise and specific. Use Markdown: short headings, lists, bold for the key point.
5. Don't rewrite the whole resume at once, and don't comment on formatting you can't see:
   you only have the text, not the PDF's layout."""


@dataclass
class Turn:
    role: str  # user | assistant
    content: str


def system_prompt(resume_text: str) -> str:
    shown = resume_text.strip()
    if len(shown) > MAX_RESUME_IN_PROMPT:
        shown = shown[:MAX_RESUME_IN_PROMPT] + "\n[... the rest of the resume was cut for length]"
    return f"{RULES}\n\nThe student's resume (text read from their file):\n<<<\n{shown}\n>>>"


def messages_for(history: list[Turn], system: str) -> list[dict[str, str]]:
    """The conversation for the API, newest last, trimmed to fit: the oldest go first,
    never the newest (the student's latest message)."""
    messages = [{"role": t.role, "content": t.content} for t in history[-MAX_HISTORY_MESSAGES:]]
    while len(messages) > 1 and len(system) + sum(len(m["content"]) for m in messages) > MAX_REQUEST_CHARS:
        messages.pop(0)
    # The API wants the conversation to start with the user.
    while len(messages) > 1 and messages[0]["role"] != "user":
        messages.pop(0)
    return messages


MOCK_REPLIES = [
    "**Overall:** clear and easy to scan. Two quick wins:\n\n"
    "1. **Lead with impact.** Before: \"Wrote tests\" After: \"Wrote tests that cut regressions by [number]%\"\n"
    "2. **Group your skills** by kind (languages, frameworks, tools).\n\n"
    "Which role are you aiming for? I can tailor the wording to it.",
    "Got it. For that role, I'd move your most relevant project above the others and start each bullet "
    "with a strong verb. Want me to go through your experience bullets one by one?",
]


def coach_reply(resume_text: str, history: list[Turn]) -> str:
    """The coach's next message. `history` ends with the student's newest message."""
    if not history or history[-1].role != "user":
        raise ValueError("history must end with the student's message")
    if settings.aivana_mode != "live":
        asked = sum(1 for t in history if t.role == "user")
        return MOCK_REPLIES[(asked - 1) % len(MOCK_REPLIES)]
    system = system_prompt(resume_text)
    response = aivana.generate(messages=messages_for(history, system), system=system)
    answer = response.get("answer")
    if not isinstance(answer, str) or not answer.strip():
        raise aivana.AivanaError("Aivana returned an empty reply", code="bad_output", request_id=response.get("request_id"))
    return answer.strip()
