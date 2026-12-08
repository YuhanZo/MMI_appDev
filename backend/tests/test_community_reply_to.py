"""A reply that answers a specific reply: POST .../comments with reply_to, and reply_to on Comment."""

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text, update

from app.community.models import CommunityComment
from app.main import app
from conftest import sign_in_as


def new_post(client, title: str = "SWE intern: two rounds") -> int:
    res = client.post("/api/community/posts", json={"section": "interview", "body": f"{title}\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def reply(client, post_id: int, body: str, reply_to: int | None = None):
    return client.post(f"/api/community/posts/{post_id}/comments", json={"body": body, "reply_to": reply_to})


def comments(client, post_id: int) -> list[dict]:
    return client.get(f"/api/community/posts/{post_id}/comments").json()


def test_a_reply_says_which_reply_it_answers(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    first = reply(client, post, "How long did the OA take? " + "Details. " * 20).json()

    sign_in_as(client, "bob")
    res = reply(client, post, "About 90 minutes.", reply_to=first["id"])
    assert res.status_code == 201
    quoted = res.json()["reply_to"]
    assert quoted["id"] == first["id"] and quoted["author"] == first["author"] and quoted["removed"] is False
    assert quoted["excerpt"].startswith("How long did the OA take?")
    assert len(quoted["excerpt"]) <= 80 and quoted["excerpt"].endswith("…")

    listed = comments(client, post)
    assert listed[0]["reply_to"] is None  # a plain reply
    assert listed[1]["reply_to"] == quoted


def test_only_a_visible_reply_in_the_same_post_can_be_answered(client, session):
    sign_in_as(client, "alice")
    post = new_post(client)
    other = new_post(client, "Another topic")
    elsewhere = reply(client, other, "In another topic.").json()["id"]
    hidden = reply(client, post, "Spam.").json()["id"]
    session.execute(update(CommunityComment).where(CommunityComment.id == hidden).values(hidden=True))
    session.commit()

    for target in (elsewhere, hidden, 99999):
        res = reply(client, post, "Answering.", reply_to=target)
        assert res.status_code == 422
        assert res.json()["detail"]["code"] == "bad_reply_to"


def test_an_answered_reply_that_is_removed_shows_as_removed(client, session):
    sign_in_as(client, "alice")
    post = new_post(client)
    deleted = reply(client, post, "I'll delete this.").json()["id"]
    hidden = reply(client, post, "This gets hidden.").json()["id"]

    sign_in_as(client, "bob")
    reply(client, post, "Answer to the deleted one.", reply_to=deleted)
    reply(client, post, "Answer to the hidden one.", reply_to=hidden)

    sign_in_as(client, "alice")
    assert client.delete(f"/api/community/comments/{deleted}").status_code == 204
    session.execute(update(CommunityComment).where(CommunityComment.id == hidden).values(hidden=True))
    session.commit()

    answers = [c for c in comments(client, post) if c["body"].startswith("Answer to")]
    assert [a["reply_to"] for a in answers] == [
        {"id": deleted, "author": None, "excerpt": None, "removed": True},
        {"id": hidden, "author": None, "excerpt": None, "removed": True},
    ]


def test_old_databases_get_the_reply_to_column(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    try:
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(30), password_hash VARCHAR(255), email VARCHAR(255), created_at DATETIME)"))
            conn.execute(text(
                "CREATE TABLE community_comments (id INTEGER PRIMARY KEY, post_id INTEGER, user_id INTEGER, body TEXT, "
                "author_label VARCHAR(200), hidden BOOLEAN, created_at DATETIME)"
            ))
            conn.execute(text("INSERT INTO community_comments (post_id, user_id, body, author_label, hidden) VALUES (1, 1, 'Old reply', 'Anonymous', 0)"))
        configured = app.state.engine
        app.state.engine = engine
        try:
            with TestClient(app):  # runs startup: create_all, then the added columns
                pass
        finally:
            app.state.engine = configured
        assert "reply_to_id" in {c["name"] for c in inspect(engine).get_columns("community_comments")}
        with engine.connect() as conn:
            assert conn.execute(text("SELECT body, reply_to_id FROM community_comments")).one() == ("Old reply", None)
    finally:
        engine.dispose()


def test_a_reply_can_be_anonymous_and_its_answers_and_notifications_say_so(client):
    sign_in_as(client, "alice")
    post = new_post(client)

    sign_in_as(client, "bob")
    res = client.post(f"/api/community/posts/{post}/comments", json={"body": "My OA was similar.", "anonymous": True})
    assert res.status_code == 201
    anon = res.json()
    assert anon["author"] == "Anonymous" and anon["mine"] is True
    assert reply(client, post, "Named reply.").json()["author"] == "bob"  # the default is the username

    sign_in_as(client, "carol")
    answer = reply(client, post, "Which company?", reply_to=anon["id"]).json()
    assert answer["reply_to"]["author"] == "Anonymous"
    assert "bob" not in str(comments(client, post)[0])

    sign_in_as(client, "alice")
    actors = [n["actor"] for n in client.get("/api/community/notifications").json()]
    assert actors == ["carol"]  # merged: the latest replier; bob's anonymous reply never named him
