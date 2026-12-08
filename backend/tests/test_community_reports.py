"""Reporting posts and replies; enough reports hide them until a moderator looks."""

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import sessionmaker

from app.community.models import CommunityComment, CommunityPost, CommunityReport
from app.community.reports import hide_comment
from conftest import sign_in_as


def new_post(client) -> int:
    res = client.post("/api/community/posts", json={"section": "question", "body": "A question\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def report(client, **target):
    return client.post("/api/community/reports", json={"reason": "confidential", **target})


def test_reporting_needs_an_account(client):
    assert report(client, post_id=1).status_code == 401


def test_a_report_is_saved_with_its_reason_and_note(client, session):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    res = client.post("/api/community/reports", json={"post_id": post_id, "reason": "spam", "note": " Ad link "})
    assert res.status_code == 201 and res.json() == {"hidden": False}

    saved = session.scalar(select(CommunityReport))
    assert (saved.post_id, saved.comment_id, saved.reason, saved.note, saved.status) == (post_id, None, "spam", "Ad link", "open")
    assert client.get(f"/api/community/posts/{post_id}").status_code == 200  # one report doesn't hide it


@pytest.mark.parametrize(
    "body",
    [
        {"reason": "spam"},  # nothing reported
        {"post_id": 1, "comment_id": 1, "reason": "spam"},  # both
        {"post_id": 1, "reason": "boring"},
        {"post_id": 1, "reason": "spam", "note": "x" * 501},
    ],
)
def test_bad_reports_are_refused(signed_in, body):
    assert signed_in.post("/api/community/reports", json=body).status_code == 422


def test_once_per_person_and_not_your_own(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    assert report(client, post_id=post_id).json()["detail"]["code"] == "own_content"

    sign_in_as(client, "bob")
    assert report(client, post_id=post_id).status_code == 201
    assert report(client, post_id=post_id).json()["detail"]["code"] == "already_reported"
    assert report(client, post_id=999).status_code == 404


def test_three_reporters_hide_a_post(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    results = []
    for name in ("bob", "carol", "dave"):
        sign_in_as(client, name)
        results.append(report(client, post_id=post_id).json()["hidden"])

    assert results == [False, False, True]
    assert client.get(f"/api/community/posts/{post_id}").status_code == 404
    assert client.get("/api/community/posts", params={"section": "question"}).json()["total"] == 0
    sign_in_as(client, "erin")
    assert report(client, post_id=post_id).status_code == 404  # already hidden


def test_three_reporters_hide_a_reply_and_it_stops_counting(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Rude reply."}).json()["id"]
    own = report(client, comment_id=reply_id).json()["detail"]
    assert own["code"] == "own_content" and own["message"] == "You can't report your own reply."

    for name in ("carol", "dave", "erin"):
        sign_in_as(client, name)
        report(client, comment_id=reply_id)
    assert client.get(f"/api/community/posts/{post_id}/comments").json() == []
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 0


def test_deleting_reported_content_deletes_its_reports(client, session):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "A reply."}).json()["id"]
    sign_in_as(client, "carol")
    report(client, post_id=post_id)
    report(client, comment_id=reply_id)

    sign_in_as(client, "bob")
    client.delete(f"/api/community/comments/{reply_id}")
    assert [r.post_id for r in session.scalars(select(CommunityReport))] == [post_id]
    sign_in_as(client, "alice")
    client.delete(f"/api/community/posts/{post_id}")
    session.expire_all()
    assert list(session.scalars(select(CommunityReport))) == []


def test_a_reply_hidden_twice_at_once_leaves_the_count_right(client, db_engine):
    """Two requests that both saw the reply visible (two reports crossing the threshold at
    the same moment) hide it once: the post's reply count drops by one, not two."""
    from sqlalchemy.orm import sessionmaker

    from app.community.models import CommunityComment, CommunityPost
    from app.community.reports import hide_comment

    sign_in_as(client, "alice")
    post_id = client.post("/api/community/posts", json={"section": "question", "body": "A question\\nDetails."}).json()["id"]
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Spam."}).json()["id"]
    client.post(f"/api/community/posts/{post_id}/comments", json={"body": "A real answer."})

    Session = sessionmaker(bind=db_engine)
    first, second = Session(), Session()
    try:
        seen_by_first, seen_by_second = first.get(CommunityComment, reply_id), second.get(CommunityComment, reply_id)
        assert not seen_by_first.hidden and not seen_by_second.hidden  # both think it's visible
        hide_comment(first, seen_by_first)
        first.commit()
        hide_comment(second, seen_by_second)
        second.commit()
        assert second.get(CommunityPost, post_id).comment_count == 1
    finally:
        first.close()
        second.close()


def test_a_reply_under_a_hidden_post_cannot_be_reported(client, session):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    reply_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "A reply."}).json()["id"]
    session.execute(update(CommunityPost).where(CommunityPost.id == post_id).values(hidden=True))
    session.commit()

    sign_in_as(client, "bob")
    res = report(client, comment_id=reply_id)
    assert res.status_code == 404 and res.json()["detail"]["code"] == "not_found"
