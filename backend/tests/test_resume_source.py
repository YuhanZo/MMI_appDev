"""The Resume Studio editor's Typst draft: GET/PUT /api/resume/source."""

import pytest

from app.schemas import MAX_RESUME_SOURCE_CHARS
from conftest import sign_in_as

SOURCE = '= Alex Doe\n*Software Engineer Intern* #h(1fr) 2026\n'


@pytest.fixture(autouse=True)
def _signed_in(signed_in):
    """Drafts belong to an account."""


def test_empty_until_first_saved(client):
    assert client.get("/api/resume/source").json() == {"source": "", "updated_at": None}


def test_saves_and_replaces_the_draft(client):
    saved = client.put("/api/resume/source", json={"source": SOURCE})
    assert saved.status_code == 200
    assert saved.json()["source"] == SOURCE
    assert saved.json()["updated_at"].endswith("Z")

    client.put("/api/resume/source", json={"source": SOURCE + "more"})
    assert client.get("/api/resume/source").json()["source"] == SOURCE + "more"


def test_an_empty_draft_can_be_saved(client):
    client.put("/api/resume/source", json={"source": SOURCE})
    assert client.put("/api/resume/source", json={"source": ""}).json()["source"] == ""


def test_saving_the_draft_does_not_change_the_resume_in_use(client):
    client.put("/api/resume/source", json={"source": SOURCE})
    assert client.get("/api/resume/versions").json()["versions"] == []


@pytest.mark.parametrize(
    "body", [{"source": "x" * (MAX_RESUME_SOURCE_CHARS + 1)}, {}, {"source": SOURCE, "extra": 1}, {"source": None}]
)
def test_rejects_bad_drafts(client, body):
    assert client.put("/api/resume/source", json=body).status_code == 422


def test_each_account_sees_only_its_own(client):
    client.put("/api/resume/source", json={"source": SOURCE})
    sign_in_as(client, "other")
    assert client.get("/api/resume/source").json()["source"] == ""


def test_signed_out_is_401(client):
    client.post("/api/auth/logout")
    assert client.get("/api/resume/source").status_code == 401
    assert client.put("/api/resume/source", json={"source": SOURCE}).status_code == 401
