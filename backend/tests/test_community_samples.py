"""The sample community posts load once, look like real use, and can be removed."""

from sqlalchemy import func, select

from app.auth.models import User
from app.community.models import CommunityComment, CommunityPost, CommunityVote
from app.community.samples import AUTHORS, POSTS, load_samples, remove_samples


def count(session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_samples_load_once_and_show_in_the_community(client, db_engine, session):
    assert load_samples(db_engine) is True
    assert load_samples(db_engine) is False  # running again adds nothing
    assert count(session, CommunityPost) == len(POSTS) + 1  # and the pinned About post

    page = client.get("/api/community/posts", params={"limit": 50}).json()
    assert page["total"] == len(POSTS) + 1
    assert page["items"][0]["pinned"] is True and page["items"][0]["title"].startswith("About the Community")
    assert [p for p in page["items"] if p["pinned"]] == [page["items"][0]]
    assert {p["author"] for p in page["items"]} == set(AUTHORS.values())  # labels, never usernames
    assert {p["section"] for p in page["items"]} == {"interview", "question", "experience"}


def test_the_counts_match_the_comments_and_votes(db_engine, session):
    load_samples(db_engine)
    for post in session.scalars(select(CommunityPost)):
        assert post.comment_count == count_where(session, CommunityComment, post.id)
        assert post.vote_count == count_where(session, CommunityVote, post.id)
        assert post.view_count > 0 and post.last_activity_at >= post.created_at
    # Nobody votes for their own post.
    own = session.scalar(
        select(func.count()).select_from(CommunityVote)
        .join(CommunityPost, CommunityPost.id == CommunityVote.post_id)
        .where(CommunityPost.user_id == CommunityVote.user_id)
    )
    assert own == 0


def count_where(session, model, post_id) -> int:
    return session.scalar(select(func.count()).select_from(model).where(model.post_id == post_id))


def test_sample_accounts_are_labeled_and_cannot_be_signed_into(client, db_engine, session):
    load_samples(db_engine)
    assert set(session.scalars(select(User.username))) == set(AUTHORS)
    assert all(u.startswith("sample-") for u in AUTHORS)
    res = client.post("/api/auth/login", json={"username": "sample-alex", "password": "password123"})
    assert res.status_code == 401


def test_removing_takes_away_everything_the_samples_added(client, db_engine, session):
    load_samples(db_engine)
    client.post("/api/auth/register", json={"username": "student", "password": "password123"})
    post_id = client.get("/api/community/posts").json()["items"][0]["id"]
    client.post(f"/api/community/posts/{post_id}/comments", json={"body": "A real comment on a sample."})
    client.post("/api/community/posts", json={"section": "question", "body": "My own post\nStays."})

    assert remove_samples(db_engine) == len(AUTHORS)
    assert [p["title"] for p in client.get("/api/community/posts").json()["items"]] == ["My own post"]
    assert count(session, CommunityComment) == 0 and count(session, CommunityVote) == 0
    assert list(session.scalars(select(User.username))) == ["student"]
    assert remove_samples(db_engine) == 0
