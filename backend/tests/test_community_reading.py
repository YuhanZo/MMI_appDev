"""New, unread and read posts for each account (community/reading.py): the marks on posts,
view=unread / view=mine, and GET /api/community/unread."""

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select, update

from app.community.models import CommunityComment, CommunityPost, CommunityRead
from conftest import sign_in_as


def new_post(client, title: str = "SWE intern: two rounds", section: str = "interview") -> int:
    res = client.post("/api/community/posts", json={"section": section, "body": f"{title}\nDetails."})
    assert res.status_code == 201
    return res.json()["id"]


def reply(client, post_id: int, body: str = "Thanks for sharing!") -> int:
    res = client.post(f"/api/community/posts/{post_id}/comments", json={"body": body})
    assert res.status_code == 201
    return res.json()["id"]


def marks(client, post_id: int, **params) -> dict:
    items = client.get("/api/community/posts", params={"section": "interview", **params}).json()["items"]
    item = next(p for p in items if p["id"] == post_id)
    return {k: item[k] for k in ("new", "unread", "read")}


def unread(client) -> int:
    res = client.get("/api/community/unread")
    assert res.status_code == 200
    return res.json()["topics"]


def titles(client, view: str) -> list[str]:
    res = client.get("/api/community/posts", params={"view": view})
    assert res.status_code == 200
    return [p["title"] for p in res.json()["items"]]


def test_replies_by_others_are_unread_for_the_author_until_opened(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    assert marks(client, post) == {"new": False, "unread": 0, "read": True}  # her own post

    sign_in_as(client, "bob")
    reply(client, post)
    reply(client, post, "One more thing.")

    sign_in_as(client, "alice")
    assert marks(client, post)["unread"] == 2
    assert unread(client) == 1

    opened = client.get(f"/api/community/posts/{post}").json()
    assert opened["unread"] == 0 and opened["read"] is True
    assert marks(client, post)["unread"] == 0
    assert unread(client) == 0


def test_replying_tracks_a_post_and_own_replies_never_count(client):
    sign_in_as(client, "alice")
    post = new_post(client)

    sign_in_as(client, "bob")
    reply(client, post)  # bob now tracks it, and has read it up to his reply
    assert marks(client, post)["unread"] == 0

    sign_in_as(client, "carol")
    reply(client, post, "Same here.")

    sign_in_as(client, "bob")
    assert marks(client, post)["unread"] == 1
    reply(client, post, "Good to know.")  # replying reads up to the newest reply
    assert marks(client, post)["unread"] == 0


def test_posts_only_opened_or_voted_on_are_not_tracked(client):
    sign_in_as(client, "alice")
    post = new_post(client)

    sign_in_as(client, "bob")
    client.get(f"/api/community/posts/{post}")
    client.post(f"/api/community/posts/{post}/vote")

    sign_in_as(client, "carol")
    reply(client, post)

    sign_in_as(client, "bob")
    assert marks(client, post) == {"new": False, "unread": 0, "read": True}
    assert unread(client) == 0


def test_hidden_and_deleted_replies_are_not_unread(client, session):
    sign_in_as(client, "alice")
    post = new_post(client)

    sign_in_as(client, "bob")
    hidden = reply(client, post, "Spam.")
    deleted = reply(client, post, "Oops, wrong post.")
    reply(client, post, "A real reply.")
    client.delete(f"/api/community/comments/{deleted}")
    session.execute(update(CommunityComment).where(CommunityComment.id == hidden).values(hidden=True))
    session.commit()

    sign_in_as(client, "alice")
    assert marks(client, post)["unread"] == 1


def test_a_hidden_post_is_not_counted(client, session):
    sign_in_as(client, "alice")
    post = new_post(client)
    sign_in_as(client, "bob")
    reply(client, post)
    session.execute(update(CommunityPost).values(hidden=True))
    session.commit()

    sign_in_as(client, "alice")
    assert unread(client) == 0
    assert titles(client, "unread") == []


def test_new_means_someone_elses_recent_post_never_opened(client, session):
    sign_in_as(client, "alice")
    recent = new_post(client, "Recent report")
    old = new_post(client, "Old report")
    session.execute(
        update(CommunityPost).where(CommunityPost.id == old).values(created_at=datetime.now(timezone.utc) - timedelta(days=3))
    )
    session.commit()
    assert marks(client, recent)["new"] is False  # her own

    sign_in_as(client, "bob")
    assert marks(client, recent) == {"new": True, "unread": 0, "read": False}
    assert marks(client, old) == {"new": False, "unread": 0, "read": False}
    client.get(f"/api/community/posts/{recent}")
    assert marks(client, recent) == {"new": False, "unread": 0, "read": True}


def test_unread_and_my_topics_views_cross_sections(client):
    sign_in_as(client, "alice")
    asked = new_post(client, "When do applications open?", section="question")
    shared = new_post(client, "SWE intern: two rounds")
    new_post(client, "Quiet post")

    sign_in_as(client, "bob")
    reply(client, asked)
    other = new_post(client, "Bob's own report")

    sign_in_as(client, "alice")
    reply(client, other)
    assert titles(client, "unread") == ["When do applications open?"]
    assert sorted(titles(client, "mine")) == sorted(["Bob's own report", "Quiet post", "SWE intern: two rounds", "When do applications open?"])
    assert shared  # listed in mine even with no replies

    page = client.get("/api/community/posts", params={"view": "mine", "limit": 2}).json()
    assert len(page["items"]) == 2 and page["total"] == 4


def test_signed_out_gets_no_marks_and_no_personal_views(client):
    sign_in_as(client, "alice")
    post = new_post(client)
    client.cookies.clear()

    assert marks(client, post) == {"new": False, "unread": 0, "read": False}
    assert client.get("/api/community/unread").status_code == 401
    for view in ("unread", "mine"):
        res = client.get("/api/community/posts", params={"view": view})
        assert res.status_code == 401
        assert res.json()["detail"]["code"] == "not_signed_in"


def test_deleting_a_post_removes_its_read_rows(client, session):
    sign_in_as(client, "alice")
    post = new_post(client)
    sign_in_as(client, "bob")
    client.get(f"/api/community/posts/{post}")
    assert session.scalar(select(func.count()).select_from(CommunityRead)) == 2

    sign_in_as(client, "alice")
    assert client.delete(f"/api/community/posts/{post}").status_code == 204
    assert session.scalar(select(func.count()).select_from(CommunityRead)) == 0


def test_unread_and_my_topics_can_be_narrowed_to_a_section(client):
    sign_in_as(client, "alice")
    asked = new_post(client, "When do applications open?", section="question")
    new_post(client, "SWE intern: two rounds")
    sign_in_as(client, "bob")
    reply(client, asked)

    sign_in_as(client, "alice")
    def in_section(view: str, section: str) -> list[str]:
        page = client.get("/api/community/posts", params={"view": view, "section": section}).json()
        return [p["title"] for p in page["items"]]

    assert in_section("unread", "question") == ["When do applications open?"]
    assert in_section("unread", "interview") == []
    assert in_section("mine", "interview") == ["SWE intern: two rounds"]
