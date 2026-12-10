"""The AI editor on the Resume Studio's editor page (POST /api/resume/editor/edit)."""

from datetime import datetime, timedelta, timezone

import pytest

from app import aivana, resume_edit
from app.config import settings
from app.models import ResumeChatState, ResumeEditUseRecord
from app.routers import resume as resume_router

SOURCE = '#let name = "Your Name"\n= #name\n- Built a feature that ... used by ... people\n- Wrote tests\n'


@pytest.fixture(autouse=True)
def _signed_in(signed_in):
    """The editor belongs to an account."""


def edit(client, instruction, source=SOURCE):
    return client.post("/api/resume/editor/edit", json={"source": source, "instruction": instruction})


def live_aivana(monkeypatch, answer):
    calls = []

    def fake_generate(prompt="", **kwargs):
        calls.append({"prompt": prompt, **kwargs})
        return {"answer": answer, "request_id": "req_1"}

    monkeypatch.setattr(settings, "aivana_mode", "live")
    monkeypatch.setattr(aivana, "generate", fake_generate)
    return calls


def test_carries_out_the_instruction_and_counts_one_use(client, session, monkeypatch):
    calls = live_aivana(monkeypatch, '```json\n{"edits": [{"find": "\\"Your Name\\"", "replace": "\\"Nancy\\""}]}\n```')
    res = edit(client, "  Change my name to Nancy  ")
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == SOURCE.replace('"Your Name"', '"Nancy"')
    assert body["changes"] == [{"before": '"Your Name"', "after": '"Nancy"'}]
    assert body["left_today"] == 19
    assert session.query(ResumeEditUseRecord).count() == 1
    # Its own role: the editor's rules, the draft and the instruction.
    assert "You are a resume editor" in calls[0]["system"]
    assert "Don't ask questions" in calls[0]["system"]
    assert "Never invent facts" in calls[0]["system"]
    assert SOURCE in calls[0]["prompt"] and "Change my name to Nancy" in calls[0]["prompt"]


def test_edits_that_dont_fit_the_draft_are_dropped(client, monkeypatch):
    live_aivana(
        monkeypatch,
        '{"edits": [{"find": "not in the draft", "replace": "x"}, {"find": "...", "replace": "y"},'
        ' {"find": "Wrote tests", "replace": "Wrote 40 unit tests"}]}',
    )
    body = edit(client, "Say I wrote 40 unit tests").json()  # "..." appears twice: it can't be placed
    assert body["changes"] == [{"before": "Wrote tests", "after": "Wrote 40 unit tests"}]


def test_nothing_that_fits_is_a_422_and_not_counted(client, session, monkeypatch):
    live_aivana(monkeypatch, '{"edits": [{"find": "nowhere", "replace": "x"}]}')
    res = edit(client, "Make it shine")
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "cant_apply"
    assert session.query(ResumeEditUseRecord).count() == 0
    assert client.get("/api/resume/chat").json()["left_today"] == 20


def test_aivana_failures_are_502_and_not_counted(client, monkeypatch):
    live_aivana(monkeypatch, "not json at all")
    res = edit(client, "Make it shine")
    assert res.status_code == 502
    assert res.json()["detail"]["code"] == "bad_output"
    assert client.get("/api/resume/chat").json()["left_today"] == 20


def test_shares_the_daily_limit_with_the_mentor(client, monkeypatch):
    monkeypatch.setattr(resume_router, "DAILY_CHAT_LIMIT", 1)
    live_aivana(monkeypatch, '{"edits": [{"find": "Wrote tests", "replace": "Wrote unit tests"}]}')
    assert edit(client, "Say unit tests").status_code == 200
    res = edit(client, "Again")
    assert res.status_code == 429
    assert res.json()["detail"]["code"] == "daily_limit"
    assert client.get("/api/resume/chat").json()["left_today"] == 0


def test_one_request_at_a_time(client, session, monkeypatch):
    live_aivana(monkeypatch, '{"edits": []}')
    edit(client, "warm up")  # creates the state row
    state = session.query(ResumeChatState).one()
    state.busy_until = datetime.now(timezone.utc) + timedelta(seconds=60)
    session.commit()
    res = edit(client, "Change my name to Nancy")
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "busy"


def test_mock_mode_carries_out_change_x_to_y(client):
    res = edit(client, "Change Your Name to Nancy.")
    assert res.status_code == 200
    assert '"Nancy"' in res.json()["source"]


@pytest.mark.parametrize("body", [{"source": SOURCE, "instruction": "   "}, {"source": "", "instruction": "x"}, {"source": SOURCE}])
def test_rejects_bad_requests(client, body):
    assert client.post("/api/resume/editor/edit", json=body).status_code == 422


def test_signed_out_is_401(client):
    client.post("/api/auth/logout")
    assert edit(client, "x").status_code == 401


def test_apply_edits_skips_no_op_and_oversized_edits():
    edits = [
        resume_edit.Edit("Wrote tests", "Wrote tests"),
        resume_edit.Edit("Wrote tests", "x" * (resume_edit.MAX_REPLACE_CHARS + 1)),
        resume_edit.Edit("Wrote tests", "Wrote 40 unit tests"),
    ]
    source, applied = resume_edit.apply_edits(SOURCE, edits)
    assert [e.replace for e in applied] == ["Wrote 40 unit tests"]
    assert "Wrote 40 unit tests" in source
