"""Notifications about replies and Helpful votes (community/notifications.py)."""

from sqlalchemy import func, select, update

from app.community.models import CommunityNotification, CommunityPost
from conftest import sign_in_as


def new_post(client, title: str = "SWE intern: two rounds") -> int:
    res = client.post("/api/community/posts", json={"section": "interview", "body": f"{title}\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def reply(client, post_id: int, body: str = "Thanks!", reply_to: int | None = None) -> int:
    res = client.post(f"/api/community/posts/{post_id}/comments", json={"body": body, "reply_to": reply_to})
    assert res.status_code == 201
    return res.json()["id"]


def notes(client) -> list[dict]:
    res = client.get("/api/community/notifications")
    assert res.status_code == 200
    return res.json()


def unread(client) -> int:
    return client.get("/api/community/unread").json()["notifications"]


def brief(client) -> list[tuple]:
    return [(n["kind"], n["count"], n["actor"], n["read"]) for n in notes(client)]


def test_replies_to_your_topic_are_merged_while_unread(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    sign_in_as(client, "bob")
    first = reply(client, post, "First!")
    sign_in_as(client, "carol")
    reply(client, post, "Second.")

    sign_in_as(client, "alice")
    [note] = notes(client)
    assert (note["kind"], note["count"], note["read"]) == ("replied", 2, False)
    assert note["post_id"] == post and note["post_title"] == "SWE intern: two rounds"
    assert note["comment_id"] == first  # where reading starts
    assert note["actor"] == "Anonymous"  # carol's label (no Profile), never a username
    assert unread(client) == 1


def test_opening_the_topic_reads_its_notifications_and_new_ones_start_fresh(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    sign_in_as(client, "bob")
    reply(client, post)

    sign_in_as(client, "alice")
    client.get(f"/api/community/posts/{post}")
    assert brief(client) == [("replied", 1, "Anonymous", True)]
    assert unread(client) == 0

    sign_in_as(client, "bob")
    reply(client, post, "Another one.")
    sign_in_as(client, "alice")
    assert brief(client) == [("replied", 1, "Anonymous", False), ("replied", 1, "Anonymous", True)]


def test_an_answer_to_your_reply_tells_you_once_even_on_your_own_topic(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    mine = reply(client, post, "Any tips for the OA?")  # alice wrote the topic and this reply

    sign_in_as(client, "bob")
    bobs = reply(client, post, "Practice graphs.", reply_to=mine)

    sign_in_as(client, "alice")
    assert brief(client) == [("replied_to_you", 1, "Anonymous", False)]  # not also "replied"

    sign_in_as(client, "carol")
    reply(client, post, "Agreed with bob.", reply_to=bobs)
    sign_in_as(client, "bob")
    assert brief(client) == [("replied_to_you", 1, "Anonymous", False)]
    sign_in_as(client, "alice")
    assert ("replied", 1, "Anonymous", False) in brief(client)  # carol's reply is in her topic


def test_helpful_votes_are_anonymous_and_merged(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    for voter in ("bob", "carol"):
        sign_in_as(client, voter)
        client.post(f"/api/community/posts/{post}/vote")
    client.post(f"/api/community/posts/{post}/vote")  # voting again changes nothing

    sign_in_as(client, "alice")
    [note] = notes(client)
    assert (note["kind"], note["count"], note["actor"], note["comment_id"]) == ("helpful", 2, None, None)


def test_nobody_is_told_about_their_own_doings(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    mine = reply(client, post, "Adding details.")
    reply(client, post, "And more.", reply_to=mine)
    assert notes(client) == []
    assert unread(client) == 0


def test_mark_all_read(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    other = new_post(client, "Another topic")
    sign_in_as(client, "bob")
    reply(client, post)
    reply(client, other)
    client.post(f"/api/community/posts/{post}/vote")

    sign_in_as(client, "alice")
    assert unread(client) == 3
    assert client.post("/api/community/notifications/read").status_code == 204
    assert unread(client) == 0
    assert all(n["read"] for n in notes(client))


def test_hidden_topics_are_left_out_and_deleted_ones_take_their_notifications(client, session):
    sign_in_as(client, "alice")
    hidden = new_post(client, "Hidden later")
    deleted = new_post(client, "Deleted later")
    sign_in_as(client, "bob")
    reply(client, hidden)
    reply(client, deleted)

    sign_in_as(client, "alice")
    session.execute(update(CommunityPost).where(CommunityPost.id == hidden).values(hidden=True))
    session.commit()
    assert [n["post_title"] for n in notes(client)] == ["Deleted later"]
    assert unread(client) == 1

    client.delete(f"/api/community/posts/{deleted}")
    count = session.scalar(select(func.count()).select_from(CommunityNotification).where(CommunityNotification.post_id == deleted))
    assert count == 0


def test_notifications_need_an_account(client):
    assert client.get("/api/community/notifications").status_code == 401
    assert client.post("/api/community/notifications/read").status_code == 401
