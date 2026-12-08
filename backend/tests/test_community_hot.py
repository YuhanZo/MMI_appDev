"""Hot: posts active in the last two weeks, by replies x2 + Helpful x3 + views / 20."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import update

from app.community.models import CommunityPost
from app.community.router import HOT_DAYS
from conftest import sign_in_as


def new_post(client, title: str, section: str = "interview") -> int:
    res = client.post("/api/community/posts", json={"section": section, "body": f"{title}\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def set_counts(session, post_id: int, **values) -> None:
    session.execute(update(CommunityPost).where(CommunityPost.id == post_id).values(**values))
    session.commit()


def hot(client, **params) -> list[str]:
    res = client.get("/api/community/posts", params={"sort": "hot", **params})
    assert res.status_code == 200
    return [p["title"] for p in res.json()["items"]]


def test_hot_ranks_by_replies_helpful_and_views(client, session):
    sign_in_as(client, "alice")
    talked = new_post(client, "Lots of replies")  # 5 replies: 10
    liked = new_post(client, "Lots of Helpful")  # 4 votes: 12
    seen = new_post(client, "Lots of views")  # 300 views: 15
    quiet = new_post(client, "Quiet")  # 0
    set_counts(session, talked, comment_count=5)
    set_counts(session, liked, vote_count=4)
    set_counts(session, seen, view_count=300)
    assert hot(client) == ["Lots of views", "Lots of Helpful", "Lots of replies", "Quiet"]
    assert quiet


def test_hot_only_counts_recent_activity_and_ignores_pinning(client, session):
    sign_in_as(client, "alice")
    old = new_post(client, "Old but famous")
    pinned = new_post(client, "Pinned rules", section="question")
    new_post(client, "Fresh report")
    long_ago = datetime.now(timezone.utc) - timedelta(days=HOT_DAYS + 1)
    set_counts(session, old, view_count=10_000, last_activity_at=long_ago)
    set_counts(session, pinned, pinned=True)

    assert hot(client) == ["Fresh report", "Pinned rules"]  # same heat: latest activity first
    assert hot(client, section="interview") == ["Fresh report"]  # a pinned post doesn't join other sections


def test_hot_can_be_empty(client, session):
    sign_in_as(client, "alice")
    post = new_post(client, "Old report")
    set_counts(session, post, last_activity_at=datetime.now(timezone.utc) - timedelta(days=HOT_DAYS + 1))
    assert hot(client) == []


def test_all_sections_together_by_default(client):
    sign_in_as(client, "alice")
    new_post(client, "A report")
    new_post(client, "A question", section="question")
    new_post(client, "A story", section="experience")
    items = client.get("/api/community/posts").json()["items"]
    assert sorted(p["section"] for p in items) == ["experience", "interview", "question"]
