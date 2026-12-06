"""Comments and "helpful" votes on community posts."""

from sqlalchemy import func, select

from app.community.models import CommunityComment, CommunityVote
from conftest import sign_in_as

POST = {"section": "experience", "body": "What helped me prepare\nMock interviews, mostly."}


def new_post(client) -> int:
    res = client.post("/api/community/posts", json=POST)
    assert res.status_code == 201
    return res.json()["id"]


# --- Votes ---


def test_voting_counts_once_and_can_be_taken_back(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")

    assert client.post(f"/api/community/posts/{post_id}/vote").json() == {"votes": 1, "voted": True}
    assert client.post(f"/api/community/posts/{post_id}/vote").json() == {"votes": 1, "voted": True}  # again: no change
    listed = client.get("/api/community/posts").json()["items"][0]
    assert listed["votes"] == 1 and listed["voted"] is True
    assert client.get(f"/api/community/posts/{post_id}").json()["voted"] is True

    assert client.delete(f"/api/community/posts/{post_id}/vote").json() == {"votes": 0, "voted": False}
    assert client.delete(f"/api/community/posts/{post_id}/vote").json() == {"votes": 0, "voted": False}


def test_votes_are_per_account(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    for name in ("bob", "carol"):
        sign_in_as(client, name)
        client.post(f"/api/community/posts/{post_id}/vote")

    sign_in_as(client, "dave")
    item = client.get("/api/community/posts").json()["items"][0]
    assert item["votes"] == 2 and item["voted"] is False
    client.cookies.clear()
    assert client.get("/api/community/posts").json()["items"][0]["voted"] is False


def test_no_voting_for_your_own_post_or_signed_out(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    assert client.post(f"/api/community/posts/{post_id}/vote").json()["detail"]["code"] == "own_post"
    client.cookies.clear()
    assert client.post(f"/api/community/posts/{post_id}/vote").status_code == 401
    assert client.post("/api/community/posts/999/vote").status_code == 401  # sign-in is checked first


def test_voting_on_an_unknown_post_is_404(signed_in):
    assert signed_in.post("/api/community/posts/999/vote").status_code == 404


# --- Comments ---


def test_comments_are_listed_oldest_first_for_everyone(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    first = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "  Thanks!  "})
    assert first.status_code == 201
    assert first.json()["body"] == "Thanks!" and first.json()["author"] == "Anonymous" and first.json()["mine"] is True
    sign_in_as(client, "bob")
    client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Same here."})

    client.cookies.clear()  # reading is open
    comments = client.get(f"/api/community/posts/{post_id}/comments").json()
    assert [(c["body"], c["mine"]) for c in comments] == [("Thanks!", False), ("Same here.", False)]
    assert all(c["author"] == "Anonymous" for c in comments)  # no profiles: never the username
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 2


def test_commenting_needs_an_account_and_some_text(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    assert client.post(f"/api/community/posts/{post_id}/comments", json={"body": "   "}).status_code == 422
    assert client.post(f"/api/community/posts/{post_id}/comments", json={"body": "x" * 2001}).status_code == 422
    assert client.post("/api/community/posts/999/comments", json={"body": "Hi"}).status_code == 404
    client.cookies.clear()
    assert client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Hi"}).status_code == 401


def test_only_the_author_deletes_a_comment(client):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    comment_id = client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Bob's."}).json()["id"]

    sign_in_as(client, "alice")  # even the post's author can't
    assert client.delete(f"/api/community/comments/{comment_id}").json()["detail"]["code"] == "not_yours"

    sign_in_as(client, "bob")
    assert client.delete(f"/api/community/comments/{comment_id}").status_code == 204
    assert client.get(f"/api/community/posts/{post_id}/comments").json() == []
    assert client.get(f"/api/community/posts/{post_id}").json()["comments"] == 0
    assert client.delete(f"/api/community/comments/{comment_id}").status_code == 404


def test_deleting_a_post_deletes_its_comments_and_votes(client, session):
    sign_in_as(client, "alice")
    post_id = new_post(client)
    sign_in_as(client, "bob")
    client.post(f"/api/community/posts/{post_id}/vote")
    client.post(f"/api/community/posts/{post_id}/comments", json={"body": "Nice."})

    sign_in_as(client, "alice")
    assert client.delete(f"/api/community/posts/{post_id}").status_code == 204
    assert session.scalar(select(func.count()).select_from(CommunityComment)) == 0
    assert session.scalar(select(func.count()).select_from(CommunityVote)) == 0
