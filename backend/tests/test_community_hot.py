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
    new_post(client, "A story", section="life")
    items = client.get("/api/community/posts").json()["items"]
    assert sorted(p["section"] for p in items) == ["interview", "life", "question"]


def test_the_three_hottest_topics_are_marked_everywhere(client, session):
    sign_in_as(client, "alice")
    ids = [new_post(client, f"Topic {i}") for i in range(5)]
    for i, post_id in enumerate(ids[:4]):
        set_counts(session, post_id, comment_count=i + 1)  # Topic 3 hottest, Topic 0 coolest of these
    old = ids[4]
    set_counts(session, old, view_count=10_000, last_activity_at=datetime.now(timezone.utc) - timedelta(days=HOT_DAYS + 1))

    marked = {p["title"] for p in client.get("/api/community/posts").json()["items"] if p["hot"]}
    assert marked == {"Topic 3", "Topic 2", "Topic 1"}
    assert client.get(f"/api/community/posts/{ids[3]}").json()["hot"] is True
    assert client.get(f"/api/community/posts/{ids[0]}").json()["hot"] is False


def test_nothing_is_marked_hot_without_any_activity(client):
    sign_in_as(client, "alice")
    new_post(client, "Quiet")
    assert [p["hot"] for p in client.get("/api/community/posts").json()["items"]] == [False]


def test_stats_count_topics_people_and_this_weeks_topics(client, session):
    sign_in_as(client, "alice")
    first = new_post(client, "Old topic")
    new_post(client, "New topic")
    hidden = new_post(client, "Hidden topic")
    sign_in_as(client, "bob")
    client.post(f"/api/community/posts/{first}/comments", json={"body": "Hi!"})
    sign_in_as(client, "carol")  # has an account but never wrote: not counted
    set_counts(session, first, created_at=datetime.now(timezone.utc) - timedelta(days=8))
    set_counts(session, hidden, hidden=True)

    client.cookies.clear()  # open to everyone
    assert client.get("/api/community/stats").json() == {"topics": 2, "members": 2, "this_week": 1}
