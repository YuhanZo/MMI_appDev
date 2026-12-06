"""What the forum-style list shows: views, latest activity, participants and pinned posts."""

from sqlalchemy import update

from app.community.models import CommunityPost
from conftest import sign_in_as


def new_post(client, title: str) -> int:
    res = client.post("/api/community/posts", json={"section": "question", "body": f"{title}\n..."})
    assert res.status_code == 201
    return res.json()["id"]


def items(client, **params):
    return client.get("/api/community/posts", params=params).json()["items"]


def test_opening_a_post_counts_a_view(client):
    sign_in_as(client, "alice")
    post_id = new_post(client, "Counting views")
    assert items(client)[0]["views"] == 0
    client.get(f"/api/community/posts/{post_id}")
    client.cookies.clear()  # signed out views count too
    assert client.get(f"/api/community/posts/{post_id}").json()["views"] == 2
    assert items(client)[0]["views"] == 2


def test_latest_puts_the_most_recently_replied_to_first(client):
    sign_in_as(client, "alice")
    older = new_post(client, "Older post")
    new_post(client, "Newer post")
    assert [p["title"] for p in items(client)] == ["Newer post", "Older post"]

    before = client.get(f"/api/community/posts/{older}").json()["last_activity_at"]
    client.post(f"/api/community/posts/{older}/comments", json={"body": "Bump with a reply."})
    assert [p["title"] for p in items(client)] == ["Older post", "Newer post"]  # latest activity
    assert [p["title"] for p in items(client, sort="new")] == ["Newer post", "Older post"]  # posting time
    assert items(client)[0]["last_activity_at"] > before


def test_participants_are_the_author_then_recent_repliers_once_each(client):
    sign_in_as(client, "alice")
    client.put("/api/profile", json={"target_role": "alice-role"})
    post_id = new_post(client, "Who joined in")
    for name in ["bob", "carol", "bob", "dave", "erin", "frank", "alice"]:
        sign_in_as(client, name)
        client.put("/api/profile", json={"target_role": f"{name}-role"})  # labels tell them apart here
        client.post(f"/api/community/posts/{post_id}/comments", json={"body": f"From {name}."})

    # Newest repliers first after the author; at most five people, each once.
    expected = ["alice-role", "frank-role", "erin-role", "dave-role", "bob-role"]
    assert items(client)[0]["participants"] == expected
    assert client.get(f"/api/community/posts/{post_id}").json()["participants"] == expected


def test_pinned_posts_come_first_in_latest_only(client, session):
    sign_in_as(client, "alice")
    pinned = new_post(client, "Pinned rules")
    new_post(client, "Regular post")
    session.execute(update(CommunityPost).where(CommunityPost.id == pinned).values(pinned=True))
    session.commit()

    latest = items(client)
    assert [p["title"] for p in latest] == ["Pinned rules", "Regular post"]
    assert latest[0]["pinned"] is True and latest[1]["pinned"] is False
    assert [p["title"] for p in items(client, sort="new")] == ["Regular post", "Pinned rules"]


def test_a_pinned_post_shows_in_every_section_in_latest(client, session):
    sign_in_as(client, "alice")
    pinned = new_post(client, "Community rules")  # posted in Questions
    client.post("/api/community/posts", json={"section": "interview", "body": "A report\n..."})
    session.execute(update(CommunityPost).where(CommunityPost.id == pinned).values(pinned=True))
    session.commit()

    assert [p["title"] for p in items(client, section="interview")] == ["Community rules", "A report"]
    assert [p["title"] for p in items(client, section="interview", sort="new")] == ["A report"]
    assert [p["title"] for p in items(client, section="interview", q="report")] == ["A report"]
