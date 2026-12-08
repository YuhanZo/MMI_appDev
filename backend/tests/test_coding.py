"""Coding interview: problems, sessions, the AI interviewer's turns and the final score.
Aivana is faked; mock mode uses canned replies."""

import pytest

from app import aivana, coding_ai
from app.coding_problems import BY_ID, PROBLEMS
from app.config import settings


@pytest.fixture(autouse=True)
def _signed_in(signed_in):
    """These endpoints need an account; sign-in itself is tested in test_auth.py and
    test_practice_accounts.py."""


FEEDBACK = {
    "understanding": 8,
    "approach": 7,
    "correctness": 6,
    "complexity": 5,
    "communication": 9,
    "overall": 7,
    "summary": "Solid approach, light on complexity.",
    "strengths": ["Clear explanation"],
    "improvements": ["State the complexity"],
}


def start(client, problem_id="budget-pair", language="python"):
    res = client.post("/api/coding/sessions", json={"problem_id": problem_id, "language": language})
    assert res.status_code == 201
    return res.json()


def say(client, session_id, content, code="", language="python"):
    return client.post(
        f"/api/coding/sessions/{session_id}/messages",
        json={"content": content, "code": code, "language": language},
    )


@pytest.fixture
def live_aivana(monkeypatch):
    """Live mode with generate() replaced; returns the calls it received."""
    calls = []
    replies = []

    def fake_generate(prompt="", **kwargs):
        calls.append({"prompt": prompt, **kwargs})
        reply = replies.pop(0) if replies else {"answer": "What would the brute force look like?", "request_id": "req_1"}
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(settings, "aivana_mode", "live")
    monkeypatch.setattr(aivana, "generate", fake_generate)
    return calls, replies


def test_problems_are_listed_without_the_interviewers_notes(client):
    res = client.get("/api/coding/problems")
    assert res.status_code == 200
    problems = res.json()
    assert [p["id"] for p in problems] == [p.id for p in PROBLEMS]
    assert set(problems[0]) == {"id", "title", "difficulty", "topic_id", "topic", "statement", "best_score", "solved"}
    assert (problems[0]["topic_id"], problems[0]["topic"]) == ("arrays-hashing", "Arrays & Hashing")
    assert all(BY_ID[p["id"]].notes not in str(p) for p in problems)


def test_starting_opens_with_the_interviewer_and_no_ai_call(client, live_aivana):
    calls, _ = live_aivana
    created = start(client, "fewest-coins", "java")

    assert created["problem"]["title"] == "Fewest Coins for an Amount"
    assert created["language"] == "java"
    assert created["status"] == "active"
    assert [m["role"] for m in created["messages"]] == ["interviewer"]
    assert "Fewest Coins for an Amount" in created["messages"][0]["content"]
    assert calls == []


def test_starting_without_a_problem_picks_one_and_an_unknown_problem_is_refused(client):
    res = client.post("/api/coding/sessions", json={})
    assert res.status_code == 201
    assert res.json()["problem"]["id"] in BY_ID
    assert client.post("/api/coding/sessions", json={"problem_id": "nope"}).status_code == 422


def test_a_message_gets_a_reply_and_both_are_saved_with_the_code(client):
    session_id = start(client)["session_id"]

    res = say(client, session_id, "I'd use a hash map.", code="def pair(prices, budget):\n    pass")
    assert res.status_code == 200
    assert res.json()["role"] == "interviewer"
    assert res.json()["content"] == coding_ai.MOCK_REPLIES[0]

    resumed = client.get(f"/api/coding/sessions/{session_id}").json()
    assert [m["role"] for m in resumed["messages"]] == ["interviewer", "candidate", "interviewer"]
    assert resumed["messages"][1]["content"] == "I'd use a hash map."
    assert resumed["code"] == "def pair(prices, budget):\n    pass"


def test_the_interviewer_sees_the_conversation_the_problem_and_the_latest_code(client, live_aivana):
    calls, _ = live_aivana
    session_id = start(client)["session_id"]
    say(client, session_id, "Brute force is two loops.", code="old code")
    say(client, session_id, "Now with a map.", code="seen = {}")

    last = calls[-1]
    assert last["system"].count("Two Items Within Budget") == 1
    assert BY_ID["budget-pair"].notes in last["system"]
    roles = [m["role"] for m in last["messages"]]
    assert roles == ["assistant", "user", "assistant", "user"]
    assert "seen = {}" in last["messages"][-1]["content"]
    assert all("old code" not in m["content"] for m in last["messages"])  # older code isn't resent


def test_a_long_conversation_is_trimmed_to_fit_the_request_limit():
    problem = BY_ID["budget-pair"]
    history = [coding_ai.Turn("candidate" if i % 2 else "interviewer", "x" * 1500) for i in range(42)]  # ends with the candidate
    system = coding_ai._system_prompt(problem, "python")

    messages = coding_ai._messages(history, system, "print(1)", "python")

    assert len(messages) <= coding_ai.MAX_HISTORY_MESSAGES
    assert len(system) + sum(len(m["content"]) for m in messages) <= coding_ai.MAX_REQUEST_CHARS
    assert messages[-1]["role"] == "user" and "print(1)" in messages[-1]["content"]


def test_when_aivana_rate_limits_nothing_is_saved_and_the_wait_is_returned(client, live_aivana):
    _, replies = live_aivana
    session_id = start(client)["session_id"]
    replies.append(aivana.AivanaError("Too many requests", status=429, code="rate_limit_exceeded", retry_after_s=12))

    res = say(client, session_id, "Hello")
    assert res.status_code == 429
    assert res.json()["detail"]["retry_after_s"] == 12
    assert len(client.get(f"/api/coding/sessions/{session_id}").json()["messages"]) == 1


def test_other_aivana_failures_are_a_502(client, live_aivana):
    _, replies = live_aivana
    session_id = start(client)["session_id"]
    replies.append(aivana.AivanaError("Upstream failed", status=502, code="upstream_error", request_id="req_x"))

    res = say(client, session_id, "Hello")
    assert res.status_code == 502
    assert res.json()["detail"]["request_id"] == "req_x"


def test_finishing_scores_the_interview_once(client, live_aivana):
    calls, replies = live_aivana
    session_id = start(client)["session_id"]
    say(client, session_id, "Hash map, O(n).", code="seen = {}")
    replies.extend([{"answer": "not json", "request_id": "req_2"}, {"structured": FEEDBACK, "request_id": "req_3"}])

    res = client.post(f"/api/coding/sessions/{session_id}/finish", json={"code": "final code", "language": "python"})
    assert res.status_code == 200
    assert res.json() == FEEDBACK
    assert "final code" in calls[-1]["prompt"] and "CANDIDATE: Hash map, O(n)." in calls[-1]["prompt"]

    again = client.post(f"/api/coding/sessions/{session_id}/finish", json={"code": "", "language": "python"})
    assert again.json() == FEEDBACK
    assert len(calls) == 3  # one reply, two scoring attempts; the second finish is stored

    session = client.get(f"/api/coding/sessions/{session_id}").json()
    assert (session["status"], session["code"], session["feedback"]) == ("completed", "final code", FEEDBACK)
    assert say(client, session_id, "One more thing").status_code == 409


def test_finishing_fails_cleanly_when_the_score_never_comes_back_valid(client, live_aivana):
    _, replies = live_aivana
    session_id = start(client)["session_id"]
    replies.extend([{"answer": "nope"}, {"answer": "still nope"}])

    res = client.post(f"/api/coding/sessions/{session_id}/finish", json={})
    assert res.status_code == 502
    assert client.get(f"/api/coding/sessions/{session_id}").json()["status"] == "active"


def test_mock_mode_scores_with_canned_feedback(client):
    session_id = start(client)["session_id"]
    res = client.post(f"/api/coding/sessions/{session_id}/finish", json={})
    assert res.json()["overall"] == coding_ai.MOCK_FEEDBACK.overall


def test_unknown_sessions_and_bad_messages_are_refused(client):
    assert client.get("/api/coding/sessions/missing").status_code == 404
    assert say(client, "missing", "hi").status_code == 404
    session_id = start(client)["session_id"]
    assert say(client, session_id, "   ").status_code == 422
    assert say(client, session_id, "hi", code="x" * 8001).status_code == 422
    assert say(client, session_id, "hi", language="cobol").status_code == 422


def test_coding_interviews_count_in_the_practice_history(client):
    scored = start(client)["session_id"]
    client.post(f"/api/coding/sessions/{scored}/finish", json={})
    start(client)  # started, not finished

    items = [i for i in client.get("/api/interview/history", params={"since": "2020-01-01T00:00:00Z"}).json() if i["mode"] == "coding"]
    assert [(i["completed"], i["answered"], i["scores"]) for i in items] == [
        (True, 1, [coding_ai.MOCK_FEEDBACK.overall]),
        (False, 0, []),
    ]
    assert items[0]["id"] == scored
    assert (items[0]["company"], items[0]["position"]) == ("", "Two Items Within Budget")


def hold(session, session_id, seconds):
    """Marks the session as held by another request until `seconds` from now."""
    from datetime import datetime, timedelta, timezone

    from app.models import CodingSessionRecord

    record = session.get(CodingSessionRecord, session_id)
    record.busy_until = datetime.now(timezone.utc) + timedelta(seconds=seconds)
    session.commit()


def test_a_second_message_while_one_is_being_answered_is_refused_without_an_ai_call(client, session, live_aivana):
    calls, _ = live_aivana
    session_id = start(client)["session_id"]
    hold(session, session_id, 60)

    res = say(client, session_id, "Hello?")
    assert res.status_code == 409 and res.json()["detail"]["code"] == "busy"
    assert calls == []
    assert len(client.get(f"/api/coding/sessions/{session_id}").json()["messages"]) == 1


def test_a_stale_hold_from_a_dead_request_does_not_lock_the_interview(client, session):
    session_id = start(client)["session_id"]
    hold(session, session_id, -1)
    assert say(client, session_id, "Hello").status_code == 200


def test_a_failed_reply_releases_the_interview(client, live_aivana):
    _, replies = live_aivana
    session_id = start(client)["session_id"]
    replies.append(aivana.AivanaError("Upstream failed", status=502, code="upstream_error"))

    assert say(client, session_id, "Hello").status_code == 502
    assert say(client, session_id, "Hello again").status_code == 200


def test_finishing_while_the_ai_is_busy_is_refused_without_scoring_twice(client, session, live_aivana):
    calls, _ = live_aivana
    session_id = start(client)["session_id"]
    hold(session, session_id, 60)

    res = client.post(f"/api/coding/sessions/{session_id}/finish", json={})
    assert res.status_code == 409 and res.json()["detail"]["code"] == "busy"
    assert calls == []


def test_the_score_prompt_ends_with_the_final_code_and_the_answer_format(client, live_aivana):
    calls, replies = live_aivana
    session_id = start(client)["session_id"]
    say(client, session_id, "Hash map, O(n).")
    replies.append({"structured": FEEDBACK})

    client.post(f"/api/coding/sessions/{session_id}/finish", json={"code": "seen = {}", "language": "python"})

    prompt = calls[-1]["prompt"]
    assert prompt.index("CANDIDATE: Hash map, O(n).") < prompt.index("```\nseen = {}\n```") < prompt.index('"understanding"')
    assert "Judge correctness from this code" in prompt
    assert "correctness is at most 2" not in prompt


def test_an_empty_editor_caps_correctness(client, live_aivana):
    calls, replies = live_aivana
    session_id = start(client)["session_id"]
    replies.append({"structured": FEEDBACK})

    client.post(f"/api/coding/sessions/{session_id}/finish", json={"code": "   ", "language": "python"})

    assert "the editor was empty" in calls[-1]["prompt"]
    assert "correctness is at most 2" in calls[-1]["prompt"]


def test_every_topic_has_a_problem():
    from app.coding_problems import TOPICS

    assert {p.topic_id for p in PROBLEMS} == set(TOPICS)


def finish_with(client, monkeypatch, problem_id, overall):
    monkeypatch.setattr(coding_ai, "MOCK_FEEDBACK", coding_ai.MOCK_FEEDBACK.model_copy(update={"overall": overall}))
    session_id = start(client, problem_id)["session_id"]
    assert client.post(f"/api/coding/sessions/{session_id}/finish", json={}).status_code == 200


def test_problems_show_the_best_score_and_whether_it_counts_as_solved(client, monkeypatch):
    finish_with(client, monkeypatch, "budget-pair", 5)
    finish_with(client, monkeypatch, "budget-pair", 8)
    finish_with(client, monkeypatch, "budget-pair", 6)
    finish_with(client, monkeypatch, "fewest-coins", 6)
    start(client, "sorted-squares")  # started, never ended: no score

    by_id = {p["id"]: p for p in client.get("/api/coding/problems").json()}
    assert (by_id["budget-pair"]["best_score"], by_id["budget-pair"]["solved"]) == (8, True)
    assert (by_id["fewest-coins"]["best_score"], by_id["fewest-coins"]["solved"]) == (6, False)  # below 7
    assert (by_id["sorted-squares"]["best_score"], by_id["sorted-squares"]["solved"]) == (None, False)


def test_each_topic_has_three_problems_with_known_difficulties():
    from collections import Counter

    from app.coding_problems import TOPICS

    assert Counter(p.topic_id for p in PROBLEMS) == {topic: 3 for topic in TOPICS}
    assert {p.difficulty for p in PROBLEMS} <= {"Easy", "Medium", "Hard"}
    assert len({p.id for p in PROBLEMS}) == len(PROBLEMS)
