"""Profile photos: /api/profile/avatar and AuthUser.avatar_url."""

import pytest

from app import avatars
from tests.conftest import sign_in_as

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 64
JPEG = b"\xff\xd8\xff\xe0" + b"\0" * 64
WEBP = b"RIFF\x40\0\0\0WEBPVP8 " + b"\0" * 64


@pytest.fixture(autouse=True)
def _signed_in(signed_in):
    """Photos belong to an account."""


def upload(client, data: bytes, name: str = "photo.png", content_type: str = "image/png"):
    return client.post("/api/profile/avatar", files={"file": (name, data, content_type)})


def test_no_photo_until_one_is_uploaded(client):
    assert client.get("/api/auth/me").json()["avatar_url"] is None
    res = client.get("/api/profile/avatar")
    assert res.status_code == 404
    assert res.json()["detail"]["code"] == "no_avatar"


@pytest.mark.parametrize(("data", "content_type"), [(PNG, "image/png"), (JPEG, "image/jpeg"), (WEBP, "image/webp")])
def test_upload_stores_the_photo_and_returns_its_url(client, data, content_type):
    res = upload(client, data)
    assert res.status_code == 200
    url = res.json()["avatar_url"]
    assert url.startswith("/api/profile/avatar?v=")
    assert client.get("/api/auth/me").json()["avatar_url"] == url

    photo = client.get(url)
    assert photo.status_code == 200
    assert photo.content == data
    assert photo.headers["content-type"] == content_type  # from its bytes, not the upload's claim
    assert "private" in photo.headers["cache-control"]


def test_a_new_photo_replaces_the_old_and_gets_a_new_url(client):
    first = upload(client, PNG).json()["avatar_url"]
    second = upload(client, JPEG, "me.jpg", "image/jpeg").json()["avatar_url"]
    assert second != first
    assert client.get("/api/profile/avatar").content == JPEG


def test_only_images_are_accepted(client):
    res = upload(client, b"%PDF-1.7 not a picture", "photo.png", "image/png")
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "bad_avatar"
    assert client.get("/api/auth/me").json()["avatar_url"] is None


def test_photos_are_at_most_2_mb(client):
    res = upload(client, PNG + b"\0" * avatars.MAX_AVATAR_BYTES)
    assert res.status_code == 413
    assert res.json()["detail"]["code"] == "avatar_too_large"


def test_removing_the_photo_brings_back_initials(client):
    upload(client, PNG)
    res = client.delete("/api/profile/avatar")
    assert res.status_code == 200
    assert res.json()["avatar_url"] is None
    assert client.get("/api/profile/avatar").status_code == 404
    assert client.delete("/api/profile/avatar").status_code == 200  # nothing to remove is fine


def test_each_account_sees_only_its_own_photo(client):
    upload(client, PNG)
    sign_in_as(client, "other")
    assert client.get("/api/auth/me").json()["avatar_url"] is None
    assert client.get("/api/profile/avatar").status_code == 404


def test_signing_in_returns_the_photo_url(client):
    url = upload(client, PNG).json()["avatar_url"]
    client.post("/api/auth/logout")
    res = client.post("/api/auth/login", json={"username": "student", "password": "password123"})
    assert res.json()["avatar_url"] == url


def test_signed_out_is_401(client):
    client.post("/api/auth/logout")
    assert upload(client, PNG).status_code == 401
    assert client.get("/api/profile/avatar").status_code == 401
    assert client.delete("/api/profile/avatar").status_code == 401
