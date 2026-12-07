"""How much one account may post in a day."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import update

from app.community import router as community
from app.community.models import CommunityPost
from app.config import settings
from conftest import sign_in_as


@pytest.fixture(autouse=True)
def small_limits(monkeypatch):
    monkeypatch.setattr(community, "MAX_POSTS_PER_DAY", 2)
    monkeypatch.setattr(community, "MAX_REPLIES_PER_DAY", 3)


def post(client):
    return client.post("/api/community/posts", json={"section": "question", "body": "A question\n..."})


def test_the_daily_limit_on_topics(signed_in, session):
    assert [post(signed_in).status_code for _ in range(2)] == [201, 201]
    res = post(signed_in)
    assert res.status_code == 429
    assert res.json()["detail"] == {"message": "You can post 2 topics a day. Try again tomorrow.", "code": "daily_limit"}

    # A day later, posting works again.
    session.execute(update(CommunityPost).values(created_at=datetime.now(timezone.utc) - timedelta(days=1, minutes=1)))
    session.commit()
    assert post(signed_in).status_code == 201


def test_the_daily_limit_on_replies_is_per_account(client):
    sign_in_as(client, "alice")
    post_id = post(client).json()["id"]
    reply = lambda: client.post(f"/api/community/posts/{post_id}/comments", json={"body": "More."}).status_code
    assert [reply() for _ in range(4)] == [201, 201, 201, 429]
    sign_in_as(client, "bob")
    assert reply() == 201


def test_moderators_have_no_limit(client, monkeypatch):
    monkeypatch.setattr(settings, "community_moderators", "mod")
    sign_in_as(client, "mod")
    assert [post(client).status_code for _ in range(3)] == [201, 201, 201]
