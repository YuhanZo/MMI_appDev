"""Practice belongs to an account: signed out it can't start, and each account sees
only its own interviews, coding interviews, statistics and scores."""

import pytest
from sqlalchemy import create_engine, inspect, text
from fastapi.testclient import TestClient

from app.main import app
from app.routers import interview as interview_router
from conftest import sign_in_as

SINCE = "1970-01-01T00:00:00Z"
FIVE = [f"Question {i}?" for i in range(1, 6)]


@pytest.mark.parametrize(
    "method,path,body",
    [
        ("post", "/api/interview/sessions", {"company": "Aivana", "position": "Engineer", "mode": "behavioral"}),
        ("post", "/api/interview/sessions/abc/answers", {"question_index": 0, "answer": "x", "answer_type": "text"}),
        ("post", "/api/interview/sessions/abc/summary", None),
        ("get", f"/api/interview/stats?mode=behavioral&since={SINCE}", None),
        ("get", f"/api/interview/history?since={SINCE}", None),
        ("post", "/api/coding/sessions", {"problem_id": "budget-pair", "language": "python"}),
        ("get", "/api/coding/sessions/abc", None),
        ("post", "/api/coding/sessions/abc/messages", {"content": "hi", "code": "", "language": "python"}),
        ("post", "/api/coding/sessions/abc/finish", {}),
        ("post", "/api/jobs/fit-analysis", "fit"),
    ],
)
def test_signed_out_practice_and_fit_analysis_get_401(client, sample_job, sample_profile, method, path, body):
    if body == "fit":
        body = {"job": sample_job, "user_profile": sample_profile}
    res = client.request(method.upper(), path, json=body)
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "not_signed_in"


def test_browsing_still_works_signed_out(client):
    assert client.post("/api/jobs/search", json={"location": "", "job_functions": ["engineer"]}).status_code == 200
    problems = client.get("/api/coding/problems").json()
    assert problems and all(p["best_score"] is None and not p["solved"] for p in problems)


def _coding_scored(client) -> str:
    session_id = client.post("/api/coding/sessions", json={"problem_id": "budget-pair", "language": "python"}).json()["session_id"]
    assert client.post(f"/api/coding/sessions/{session_id}/finish", json={}).status_code == 200  # canned score
    return session_id


def _interview(client, monkeypatch) -> str:
    monkeypatch.setattr(interview_router, "generate_questions", lambda *args: FIVE)
    res = client.post("/api/interview/sessions", json={"company": "Aivana", "position": "Engineer", "mode": "behavioral"})
    assert res.status_code == 201
    return res.json()["session_id"]


def test_coding_interviews_are_per_account(client):
    sign_in_as(client, "alice")
    alice_session = _coding_scored(client)
    assert any(p["best_score"] for p in client.get("/api/coding/problems").json())

    sign_in_as(client, "bob")
    assert all(p["best_score"] is None for p in client.get("/api/coding/problems").json())
    assert client.get(f"/api/interview/history?since={SINCE}").json() == []
    # Someone else's interview doesn't exist for bob.
    assert client.get(f"/api/coding/sessions/{alice_session}").status_code == 404
    say = {"content": "hi", "code": "", "language": "python"}
    assert client.post(f"/api/coding/sessions/{alice_session}/messages", json=say).status_code == 404
    assert client.post(f"/api/coding/sessions/{alice_session}/finish", json={}).status_code == 404

    sign_in_as(client, "alice")
    history = client.get(f"/api/interview/history?since={SINCE}").json()
    assert [item["mode"] for item in history] == ["coding"]


def test_interviews_are_per_account(client, monkeypatch):
    sign_in_as(client, "alice")
    alice_session = _interview(client, monkeypatch)

    sign_in_as(client, "bob")
    answer = {"question_index": 0, "answer": "My answer.", "answer_type": "text"}
    assert client.post(f"/api/interview/sessions/{alice_session}/answers", json=answer).status_code == 404
    assert client.post(f"/api/interview/sessions/{alice_session}/summary").status_code == 404
    assert client.get(f"/api/interview/history?since={SINCE}").json() == []
    stats = client.get(f"/api/interview/stats?mode=behavioral&since={SINCE}").json()
    assert stats["total"] == 0

    sign_in_as(client, "alice")
    assert [item["mode"] for item in client.get(f"/api/interview/history?since={SINCE}").json()] == ["behavioral"]


def test_an_older_database_gets_the_user_id_columns(tmp_path):
    """Interviews from before accounts keep their rows, with no owner."""
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE interview_sessions (id VARCHAR(36) PRIMARY KEY, company VARCHAR(255), position VARCHAR(255), "
            "mode VARCHAR(20), status VARCHAR(20), current_question_index INTEGER, summary JSON, "
            "created_at DATETIME, updated_at DATETIME)"
        ))
        conn.execute(text(
            "CREATE TABLE coding_sessions (id VARCHAR(36) PRIMARY KEY, problem_id VARCHAR(64), language VARCHAR(20), "
            "status VARCHAR(20), code TEXT, feedback JSON, busy_until DATETIME, created_at DATETIME, updated_at DATETIME)"
        ))
        conn.execute(text("INSERT INTO interview_sessions (id, company, position, mode) VALUES ('old-1', 'A', 'B', 'behavioral')"))
    configured = app.state.engine
    app.state.engine = engine
    try:
        with TestClient(app):  # startup: create_all, then the added columns
            pass
        with TestClient(app):  # a second start changes nothing
            pass
    finally:
        app.state.engine = configured
    inspector = inspect(engine)
    for table in ("interview_sessions", "coding_sessions"):
        assert "user_id" in {c["name"] for c in inspector.get_columns(table)}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT id, user_id FROM interview_sessions")).all() == [("old-1", None)]
    engine.dispose()
