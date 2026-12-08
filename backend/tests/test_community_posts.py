"""Community posts: just text in a section, shown by the author's username or as
Anonymous; who can read and write them; and the list's search, sorting and paging."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text, update

from app.community.models import CommunityPost
from app.main import app
from conftest import sign_in_as

REPORT = {
    "section": "interview",
    "body": "Example Corp SWE intern: OA and two rounds\nOnline assessment first, then a behavioral round and a coding round.",
}


def post(client, base=None, **changes):
    res = client.post("/api/community/posts", json={**(base or REPORT), **changes})
    assert res.status_code == 201, res.json()
    return res.json()


def set_profile(client, **fields):
    assert client.put("/api/profile", json=fields).status_code == 200


# --- Who you are shown as ---


def test_posts_and_replies_show_the_username_whatever_the_profile(client):
    sign_in_as(client, "alice")
    assert client.get("/api/community/me").json() == {"label": "alice", "moderator": False}
    created = post(client)  # no Profile yet: still her username, not "Anonymous"
    assert created["author"] == "alice"

    set_profile(client, name="Alice Smith", target_role="Data Scientist", university="Ohio State")
    assert post(client)["author"] == "alice"  # never the Profile's name or role
    sign_in_as(client, "bob")
    res = client.post(f"/api/community/posts/{created['id']}/comments", json={"body": "Thanks!"})
    assert res.json()["author"] == "bob"


def test_a_post_can_be_anonymous_but_still_knows_its_author(client, session):
    sign_in_as(client, "alice")
    created = post(client, anonymous=True)
    assert created["author"] == "Anonymous" and created["mine"] is True
    assert "alice" not in str(client.get(f"/api/community/posts/{created['id']}").json())
    stored = session.get(CommunityPost, created["id"])
    assert stored.user_id is not None  # admins can still tell who wrote it
    assert post(client)["author"] == "alice"  # the default is the username


def test_older_posts_keep_the_label_they_were_written_with(client, session):
    sign_in_as(client, "alice")
    created = post(client)
    session.execute(update(CommunityPost).where(CommunityPost.id == created["id"]).values(author_label="Data Scientist · Ohio State"))
    session.commit()
    assert client.get(f"/api/community/posts/{created['id']}").json()["author"] == "Data Scientist · Ohio State"


def test_the_identity_preview_needs_an_account(client):
    assert client.get("/api/community/me").status_code == 401


# --- Writing ---


def test_the_first_line_is_the_title(signed_in):
    created = post(signed_in)
    assert created["title"] == "Example Corp SWE intern: OA and two rounds"
    assert created["excerpt"] == "Online assessment first, then a behavioral round and a coding round."
    assert created["body"] == REPORT["body"] and created["section"] == "interview"
    assert created["mine"] is True and created["votes"] == 0 and created["comments"] == 0

    one_line = post(signed_in, body="Just one line about the OA")
    assert one_line["title"] == "Just one line about the OA" and one_line["excerpt"] == ""

    long_line = post(signed_in, body="word " * 60)
    assert len(long_line["title"]) <= 120 and long_line["title"].endswith("…")


@pytest.mark.parametrize("body", [{**REPORT, "body": "  "}, {**REPORT, "body": "x" * 10_001}, {**REPORT, "section": "rant"}])
def test_bad_posts_are_refused(signed_in, body):
    assert signed_in.post("/api/community/posts", json=body).status_code == 422


def test_writing_needs_an_account_but_reading_does_not(client):
    assert client.post("/api/community/posts", json=REPORT).status_code == 401
    sign_in_as(client, "alice")
    created = post(client)
    client.cookies.clear()

    page = client.get("/api/community/posts").json()
    assert page["total"] == 1 and page["items"][0]["title"] == created["title"]
    assert client.get(f"/api/community/posts/{created['id']}").json()["mine"] is False
    assert client.put(f"/api/community/posts/{created['id']}", json={"body": "Changed"}).status_code == 401
    assert client.delete(f"/api/community/posts/{created['id']}").status_code == 401


def test_only_the_author_edits_or_deletes_and_the_section_stays(client):
    sign_in_as(client, "alice")
    created = post(client)

    sign_in_as(client, "bob")
    assert client.put(f"/api/community/posts/{created['id']}", json={"body": "Mine now"}).json()["detail"]["code"] == "not_yours"
    assert client.delete(f"/api/community/posts/{created['id']}").status_code == 403

    sign_in_as(client, "alice")
    edited = client.put(f"/api/community/posts/{created['id']}", json={"body": "Edited title\nNew text."}).json()
    assert edited["title"] == "Edited title" and edited["section"] == "interview"
    assert client.delete(f"/api/community/posts/{created['id']}").status_code == 204
    assert client.get(f"/api/community/posts/{created['id']}").status_code == 404


def test_hidden_posts_are_gone_for_everyone(signed_in, session):
    created = post(signed_in)
    session.execute(update(CommunityPost).values(hidden=True))
    session.commit()
    assert signed_in.get(f"/api/community/posts/{created['id']}").status_code == 404
    assert signed_in.get("/api/community/posts").json() == {"items": [], "total": 0}


def test_an_unknown_post_is_404(client):
    assert client.get("/api/community/posts/999").json()["detail"]["code"] == "not_found"


# --- The list ---


def test_sections_search_and_paging(signed_in):
    post(signed_in, body="Example Corp onsite\nFour rounds.")
    post(signed_in, body="Acme new grad loop\nOne long day.")
    post(signed_in, section="question", body="Is my resume too long?\nTwo pages.")
    post(signed_in, section="question", body="How do I prepare 100% for DP?\nAsking for help.")

    def titles(**params):
        return [p["title"] for p in signed_in.get("/api/community/posts", params=params).json()["items"]]

    assert titles(section="interview") == ["Acme new grad loop", "Example Corp onsite"]
    assert titles(section="question") == ["How do I prepare 100% for DP?", "Is my resume too long?"]
    assert titles(q="NEW GRAD") == ["Acme new grad loop"]
    assert titles(q="100%") == ["How do I prepare 100% for DP?"]  # % taken literally
    assert titles(q="no such thing") == []

    page = signed_in.get("/api/community/posts", params={"limit": 3, "offset": 3}).json()
    assert page["total"] == 4 and [p["title"] for p in page["items"]] == ["Example Corp onsite"]


def test_top_sorts_by_votes(signed_in, session):
    first = post(signed_in, body="Few votes")
    post(signed_in, body="No votes")
    session.execute(update(CommunityPost).where(CommunityPost.id == first["id"]).values(vote_count=5))
    session.commit()
    items = signed_in.get("/api/community/posts", params={"sort": "top"}).json()["items"]
    assert [p["title"] for p in items] == ["Few votes", "No votes"]


def test_the_list_has_an_excerpt_not_the_whole_body(signed_in):
    post(signed_in, body="Title\n" + "word " * 100)
    item = signed_in.get("/api/community/posts").json()["items"][0]
    assert len(item["excerpt"]) <= 200 and item["excerpt"].endswith("…") and "body" not in item


def test_every_category_takes_posts(client):
    sign_in_as(client, "alice")
    for section in ("interview", "question", "offer", "resume", "visa", "life"):
        res = client.post("/api/community/posts", json={"section": section, "body": f"A {section} post\nDetails."})
        assert res.status_code == 201 and res.json()["section"] == section
    assert client.post("/api/community/posts", json={"section": "experience", "body": "Old section\n."}).status_code == 422


def test_posts_from_the_old_experience_section_move_to_life(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    configured = app.state.engine
    app.state.engine = engine
    try:
        with TestClient(app):  # creates the tables
            pass
        with engine.begin() as conn:
            conn.execute(text("INSERT INTO users (username, password_hash, created_at) VALUES ('bob', 'x', CURRENT_TIMESTAMP)"))
            conn.execute(text(
                "INSERT INTO community_posts (user_id, section, title, body, author_label, vote_count, comment_count, "
                "view_count, hidden, pinned, created_at, updated_at, last_activity_at) VALUES "
                "(1, 'experience', 'Old', 'Old\\n.', 'bob', 0, 0, 0, 0, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)"
            ))
        with TestClient(app):  # startup renames the old section
            pass
        with engine.connect() as conn:
            assert conn.execute(text("SELECT section FROM community_posts")).scalar() == "life"
    finally:
        app.state.engine = configured
        engine.dispose()
