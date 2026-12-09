"""Talking the resume through with Aivana (the Resume Studio's AI tab)."""

from datetime import datetime, timedelta, timezone

import pytest

from app import aivana, resume_ai
from app.config import settings
from app.routers import resume as resume_router
from conftest import sign_in_as


def with_resume(client, text="Alex Doe\nPython, Java\nBuilt a REST API"):
    assert client.put("/api/profile", json={"resume_text": text, "resume_file_name": "r.pdf"}).status_code == 200


def send(client, content="Review my resume"):
    return client.post("/api/resume/chat", json={"content": content})


def test_starts_empty_with_the_day_s_messages_left(signed_in):
    assert signed_in.get("/api/resume/chat").json() == {"messages": [], "left_today": 20, "daily_limit": 20}


def test_a_message_gets_a_reply_and_both_are_kept(signed_in):
    with_resume(signed_in)
    res = send(signed_in, "  Review my resume  ")
    assert res.status_code == 200
    body = res.json()
    assert [(m["role"], m["content"]) for m in body["messages"]] == [
        ("user", "Review my resume"),
        ("assistant", resume_ai.MOCK_REPLIES[0]),
    ]
    assert body["left_today"] == 19
    assert signed_in.get("/api/resume/chat").json() == body


def test_aivana_sees_the_resume_in_use_and_the_conversation(signed_in, monkeypatch):
    with_resume(signed_in, "Alex Doe\nBuilt a REST API in Python")
    sent = []

    def fake_generate(**kwargs):
        sent.append(kwargs)
        return {"answer": "  Before: Built a REST API. After: Built a REST API serving [number] requests a day.  "}

    monkeypatch.setattr(settings, "aivana_mode", "live")
    monkeypatch.setattr(aivana, "generate", fake_generate)
    send(signed_in, "Strengthen my bullets")
    body = send(signed_in, "And the skills?").json()

    assert body["messages"][-1]["content"].startswith("Before: Built a REST API.")
    system = sent[-1]["system"]
    assert "Built a REST API in Python" in system
    assert "Never invent anything" in system
    assert [m["role"] for m in sent[-1]["messages"]] == ["user", "assistant", "user"]
    assert sent[-1]["messages"][-1]["content"] == "And the skills?"


def test_needs_a_resume_first(signed_in):
    res = send(signed_in)
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "no_resume"


@pytest.mark.parametrize("content", ["", "   ", "x" * 2001])
def test_rejects_an_empty_or_long_message(signed_in, content):
    with_resume(signed_in)
    assert send(signed_in, content).status_code == 422


def test_stops_at_the_daily_limit_and_start_over_doesn_t_reset_it(signed_in, monkeypatch):
    monkeypatch.setattr(resume_router, "DAILY_CHAT_LIMIT", 2)
    with_resume(signed_in)
    send(signed_in)
    cleared = signed_in.delete("/api/resume/chat").json()
    assert (cleared["messages"], cleared["left_today"]) == ([], 1)
    assert send(signed_in).json()["left_today"] == 0
    res = send(signed_in)
    assert res.status_code == 429
    assert res.json()["detail"]["code"] == "daily_limit"


def test_yesterday_s_messages_don_t_count(signed_in, session, monkeypatch):
    monkeypatch.setattr(resume_router, "DAILY_CHAT_LIMIT", 1)
    with_resume(signed_in)
    send(signed_in)
    from app.models import ResumeChatMessageRecord

    for m in session.query(ResumeChatMessageRecord):
        m.created_at = datetime.now(timezone.utc) - timedelta(days=1)
    session.commit()
    assert send(signed_in).status_code == 200


def test_one_message_at_a_time(signed_in, session):
    with_resume(signed_in)
    from sqlalchemy import select

    from app.auth.models import User
    from app.models import ResumeChatState

    uid = session.scalar(select(User.id).where(User.username == "student"))
    session.add(ResumeChatState(user_id=uid, busy_until=datetime.now(timezone.utc) + timedelta(seconds=60)))
    session.commit()
    res = send(signed_in)
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "busy"


@pytest.mark.parametrize("status,expected", [(429, 429), (500, 502)])
def test_aivana_failures_save_nothing(signed_in, monkeypatch, status, expected):
    with_resume(signed_in)

    def failing(**kwargs):
        raise aivana.AivanaError("Aivana is busy", status=status, code="rate_limited", retry_after_s=3 if status == 429 else None)

    monkeypatch.setattr(settings, "aivana_mode", "live")
    monkeypatch.setattr(aivana, "generate", failing)
    res = send(signed_in)
    assert res.status_code == expected
    if status == 429:
        assert res.json()["detail"]["retry_after_s"] == 3
    body = signed_in.get("/api/resume/chat").json()
    assert (body["messages"], body["left_today"]) == ([], 20)
    monkeypatch.setattr(settings, "aivana_mode", "mock")
    assert send(signed_in).status_code == 200  # not left busy


def test_trims_old_messages_and_a_long_resume_to_fit():
    system = resume_ai.system_prompt("x" * 20_000)
    assert "[... the rest of the resume was cut for length]" in system
    history = [resume_ai.Turn("user" if i % 2 == 0 else "assistant", "y" * 1_500) for i in range(9)]
    messages = resume_ai.messages_for(history, system)
    assert messages[0]["role"] == "user" and messages[-1] == {"role": "user", "content": "y" * 1_500}
    assert len(system) + sum(len(m["content"]) for m in messages) <= resume_ai.MAX_REQUEST_CHARS


def test_each_account_has_its_own_conversation(signed_in):
    with_resume(signed_in)
    send(signed_in)
    sign_in_as(signed_in, "other")
    assert signed_in.get("/api/resume/chat").json()["messages"] == []


def test_signed_out_gets_401(client):
    assert client.get("/api/resume/chat").status_code == 401
    assert send(client).status_code == 401
    assert client.delete("/api/resume/chat").status_code == 401
