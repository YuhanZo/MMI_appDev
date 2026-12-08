"""Featured posts: moderators pick good posts; anyone can list them (view=featured)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text

from app.config import settings
from app.main import app
from conftest import sign_in_as


@pytest.fixture(autouse=True)
def moderators(monkeypatch):
    monkeypatch.setattr(settings, "community_moderators", "mod")


def new_post(client, title: str, section: str = "interview") -> int:
    res = client.post("/api/community/posts", json={"section": section, "body": f"{title}\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def moderate(client, post_id: int, action: str, kind: str = "post"):
    return client.post("/api/community/moderate", json={"kind": kind, "id": post_id, "action": action})


def featured(client, **params) -> list[str]:
    res = client.get("/api/community/posts", params={"view": "featured", **params})
    assert res.status_code == 200
    return [p["title"] for p in res.json()["items"]]


def test_moderators_feature_and_unfeature_posts_that_anyone_can_list(client):
    sign_in_as(client, "alice")
    good = new_post(client, "A great write-up")
    new_post(client, "An ordinary post")
    question = new_post(client, "A great question", section="question")
    assert client.get(f"/api/community/posts/{good}").json()["featured"] is False

    sign_in_as(client, "mod")
    assert moderate(client, good, "feature").status_code == 204
    assert moderate(client, question, "feature").status_code == 204

    client.cookies.clear()  # reading is open
    assert sorted(featured(client)) == ["A great question", "A great write-up"]
    assert featured(client, section="question") == ["A great question"]
    assert client.get(f"/api/community/posts/{good}").json()["featured"] is True

    sign_in_as(client, "mod")
    moderate(client, good, "unfeature")
    assert featured(client) == ["A great question"]


def test_only_moderators_feature_and_only_posts(client):
    sign_in_as(client, "alice")
    post_id = new_post(client, "Mine")
    assert moderate(client, post_id, "feature").status_code == 403
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "A reply."}).json()["id"]

    sign_in_as(client, "mod")
    res = moderate(client, reply_id, "feature", kind="reply")
    assert res.status_code == 422 and res.json()["detail"]["code"] == "not_a_post"


def test_old_databases_get_the_featured_column(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    configured = app.state.engine
    app.state.engine = engine
    try:
        with engine.begin() as conn:
            conn.execute(text(
                "CREATE TABLE community_posts (id INTEGER PRIMARY KEY, user_id INTEGER, section VARCHAR(20), title VARCHAR(150), "
                "body TEXT, author_label VARCHAR(200), vote_count INTEGER, comment_count INTEGER, view_count INTEGER, "
                "hidden BOOLEAN, pinned BOOLEAN, created_at DATETIME, updated_at DATETIME, last_activity_at DATETIME)"
            ))
            conn.execute(text("INSERT INTO community_posts (user_id, section, title, body, author_label) VALUES (1, 'interview', 'Old', 'Old', 'bob')"))
        with TestClient(app):  # startup adds the column
            pass
        assert "featured" in {c["name"] for c in inspect(engine).get_columns("community_posts")}
        with engine.connect() as conn:
            assert conn.execute(text("SELECT featured FROM community_posts")).scalar() in (0, False)
    finally:
        app.state.engine = configured
        engine.dispose()
