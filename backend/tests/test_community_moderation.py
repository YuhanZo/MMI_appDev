"""Moderators (COMMUNITY_MODERATORS) review reports and hide, restore or pin."""

import pytest

from app.config import settings
from conftest import sign_in_as


@pytest.fixture(autouse=True)
def moderators(monkeypatch):
    monkeypatch.setattr(settings, "community_moderators", "Mod, other-mod")


def new_post(client, body="A question\nDetails.") -> int:
    res = client.post("/api/community/posts", json={"section": "question", "body": body})
    assert res.status_code == 201
    return res.json()["id"]


def report(client, reason="confidential", note="", **target):
    return client.post("/api/community/reports", json={"reason": reason, "note": note, **target})


def moderate(client, kind, target_id, action):
    return client.post("/api/community/moderate", json={"kind": kind, "id": target_id, "action": action})


def test_only_moderators_see_reports_or_moderate(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    assert client.get("/api/community/me").json()["moderator"] is False
    assert client.get("/api/community/reports").json()["detail"]["code"] == "not_moderator"
    assert moderate(client, "post", post_id, "hide").status_code == 403

    sign_in_as(client, "mod")  # any case
    assert client.get("/api/community/me").json()["moderator"] is True
    assert client.get("/api/community/reports").json() == []
    client.cookies.clear()
    assert client.get("/api/community/reports").status_code == 401


def test_the_queue_groups_reports_by_post_or_reply(client):
    sign_in_as(client, "alice")
    post_id = new_post(client, "OA questions inside\nHere are the exact problems...")
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Buy my course!"}).json()["id"]
    sign_in_as(client, "bob")
    report(client, note="Copies the test.", post_id=post_id)
    report(client, reason="spam", comment_id=reply_id)
    sign_in_as(client, "carol")
    report(client, reason="other", post_id=post_id)

    sign_in_as(client, "mod")
    queue = client.get("/api/community/reports").json()
    assert [(i["kind"], i["id"], i["reporters"]) for i in queue] == [("post", post_id, 2), ("reply", reply_id, 1)]
    first = queue[0]
    assert first["title"] == "OA questions inside" and first["post_id"] == post_id
    assert first["reasons"] == {"confidential": 1, "other": 1} and first["notes"] == ["Copies the test."]
    assert first["hidden"] is False and first["author"] == "alice"
    assert queue[1]["post_id"] == post_id and queue[1]["text"] == "Buy my course!"


def test_hiding_resolves_the_reports(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    report(client, post_id=post_id)

    sign_in_as(client, "mod")
    assert moderate(client, "post", post_id, "hide").status_code == 204
    assert client.get("/api/community/reports").json() == []
    assert client.get(f"/api/community/posts/{post_id}").status_code == 404


def test_dismissing_restores_what_reports_hid(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Fine reply."}).json()["id"]
    for name in ("bob", "carol", "dave"):
        sign_in_as(client, name)
        report(client, comment_id=reply_id)  # the reply first: once the post is hidden, its replies can't be reported
        report(client, post_id=post_id)
    assert client.get(f"/api/community/posts/{post_id}").status_code == 404  # hidden by reports

    sign_in_as(client, "mod")
    assert [i["hidden"] for i in client.get("/api/community/reports").json()] == [True, True]
    moderate(client, "post", post_id, "dismiss")
    moderate(client, "reply", reply_id, "dismiss")
    assert client.get("/api/community/reports").json() == []
    post = client.get(f"/api/community/posts/{post_id}").json()
    assert post["comments"] == 1
    assert [c["body"] for c in client.get(f"/api/community/posts/{post_id}/comments").json()] == ["Fine reply."]


def test_hiding_a_reply_takes_it_out_of_the_count(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Rude."}).json()["id"]
    sign_in_as(client, "mod")
    moderate(client, "reply", reply_id, "hide")
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 0
    assert client.get(f"/api/community/posts/{post_id}/comments").json() == []


def test_pinning_puts_a_post_first(client):
    sign_in_as(client, "alice")
    first = new_post(client, "First\n...")
    new_post(client, "Second\n...")
    sign_in_as(client, "mod")
    assert moderate(client, "post", first, "pin").status_code == 204
    items = client.get("/api/community/posts", params={"section": "question"}).json()["items"]
    assert [(p["title"], p["pinned"]) for p in items] == [("First", True), ("Second", False)]
    moderate(client, "post", first, "unpin")
    assert client.get("/api/community/posts", params={"section": "question"}).json()["items"][0]["title"] == "Second"


def test_bad_moderation_is_refused(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Hi."}).json()["id"]
    sign_in_as(client, "mod")
    assert moderate(client, "reply", reply_id, "pin").json()["detail"]["code"] == "not_a_post"
    assert moderate(client, "post", 999, "hide").status_code == 404
    assert moderate(client, "post", post_id, "delete").status_code == 422


def test_dismiss_does_not_bring_back_what_a_moderator_hid(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Rude."}).json()["id"]

    sign_in_as(client, "mod")
    assert moderate(client, "reply", reply_id, "hide").status_code == 204
    assert moderate(client, "post", post_id, "hide").status_code == 204
    assert moderate(client, "reply", reply_id, "dismiss").status_code == 204
    assert moderate(client, "post", post_id, "dismiss").status_code == 204
    assert client.get(f"/api/community/posts/{post_id}").status_code == 404  # still hidden


def test_dismiss_brings_back_a_reply_hidden_by_reports_and_counts_it_again(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Fine reply."}).json()["id"]
    for name in ("bob", "carol", "dave"):
        sign_in_as(client, name)
        report(client, comment_id=reply_id)
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 0

    sign_in_as(client, "mod")
    moderate(client, "reply", reply_id, "dismiss")
    moderate(client, "reply", reply_id, "dismiss")  # again: nothing more to restore
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 1
