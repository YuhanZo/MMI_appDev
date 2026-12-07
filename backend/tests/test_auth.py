"""Accounts: sign up, sign in, sign out, sessions, and the old users table."""

import base64
import hashlib
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select, text, update

from app.auth.deps import current_user, optional_user
from app.auth.legacy import LegacyTableError
from app.auth.models import AuthSession, User
from app.auth.passwords import hash_password, verify_password
from app.auth.sessions import COOKIE_NAME
from app.config import Settings, settings
from app.main import app

PASSWORD = "correct horse"


def register(client, username="alice", password=PASSWORD):
    return client.post("/api/auth/register", json={"username": username, "password": password})


def login(client, username="alice", password=PASSWORD):
    return client.post("/api/auth/login", json={"username": username, "password": password})


# --- Sign up ---


def test_register_creates_the_account_and_signs_in(client):
    res = register(client)
    assert res.status_code == 201
    assert res.json()["username"] == "alice"
    cookie = res.headers["set-cookie"].lower()
    assert f"{COOKIE_NAME}=" in cookie and "httponly" in cookie and "samesite=lax" in cookie

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json() == res.json()


def test_usernames_are_case_insensitive(client):
    assert register(client, "Alice").json()["username"] == "alice"
    client.cookies.clear()

    taken = register(client, "ALICE")
    assert taken.status_code == 409
    assert taken.json()["detail"]["code"] == "username_taken"
    assert login(client, " Alice ").status_code == 200


@pytest.mark.parametrize("username", ["ab", "a" * 31, "has space", "émile", "semi;colon", ""])
def test_register_rejects_a_bad_username(client, username):
    res = register(client, username)
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "invalid_username"



def test_the_cookie_can_be_sent_across_sites(client, monkeypatch):
    """Frontend and API on different sites need SameSite=None, which needs Secure."""
    monkeypatch.setattr(settings, "session_cookie_samesite", "none")
    monkeypatch.setattr(settings, "session_cookie_secure", True)
    cookie = register(client).headers["set-cookie"].lower()
    assert "samesite=none" in cookie and "secure" in cookie


def test_samesite_none_without_secure_is_refused_at_startup():
    with pytest.raises(ValueError, match="SESSION_COOKIE_SECURE=true"):
        Settings(session_cookie_samesite="none", session_cookie_secure=False)
    assert Settings(session_cookie_samesite="none", session_cookie_secure=True).session_cookie_samesite == "none"


@pytest.mark.parametrize("password", ["short", "x" * 129])
def test_register_rejects_a_bad_password(client, password):
    res = register(client, password=password)
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "invalid_password"


def test_a_name_given_at_sign_up_is_kept(client):
    res = client.post("/api/auth/register", json={"username": "alice", "password": PASSWORD, "name": "  Alice Smith "})
    assert res.status_code == 201
    assert res.json()["name"] == "Alice Smith"
    assert client.get("/api/auth/me").json()["name"] == "Alice Smith"
    client.post("/api/auth/logout")
    assert login(client).json()["name"] == "Alice Smith"


@pytest.mark.parametrize("name", [None, "", "   "])
def test_the_name_is_optional(client, name):
    res = client.post("/api/auth/register", json={"username": "alice", "password": PASSWORD, "name": name})
    assert res.status_code == 201
    assert res.json()["name"] is None


def test_passwords_are_stored_hashed(client, session):
    register(client)
    user = session.scalar(select(User))
    assert PASSWORD not in user.password_hash
    assert user.password_hash.startswith("$argon2id$")
    assert user.email is None


def test_password_hashes_are_salted_and_verify():
    first, second = hash_password(PASSWORD), hash_password(PASSWORD)
    assert first != second
    assert verify_password(PASSWORD, first)
    assert not verify_password("wrong password", first)
    assert not verify_password(PASSWORD, "not-a-hash")


def _scrypt_hash(password: str) -> str:
    """A hash in the format accounts had before Argon2."""
    salt = b"0123456789abcdef"
    key = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)
    return f"scrypt${2**14}$8$1${base64.b64encode(salt).decode()}${base64.b64encode(key).decode()}"


def test_an_old_scrypt_account_signs_in_and_moves_to_argon2(client, session):
    session.add(User(username="alice", password_hash=_scrypt_hash(PASSWORD)))
    session.commit()

    assert login(client, password="wrong password").status_code == 401
    assert session.scalar(select(User.password_hash)).startswith("scrypt$")  # untouched by a failed try

    assert login(client).status_code == 200
    session.expire_all()
    upgraded = session.scalar(select(User.password_hash))
    assert upgraded.startswith("$argon2id$")
    assert verify_password(PASSWORD, upgraded)
    assert login(client).status_code == 200


# --- Sign in and out ---


def test_login_with_the_right_password_signs_in(client):
    register(client)
    client.cookies.clear()
    assert client.get("/api/auth/me").status_code == 401

    res = login(client)
    assert res.status_code == 200
    assert res.json()["username"] == "alice"
    assert client.get("/api/auth/me").json()["username"] == "alice"


@pytest.mark.parametrize("username,password", [("alice", "wrong password"), ("nobody", PASSWORD)])
def test_login_failures_look_the_same(client, username, password):
    register(client)
    client.cookies.clear()

    res = login(client, username, password)
    assert res.status_code == 401
    assert res.json()["detail"] == {"message": "Incorrect username or password.", "code": "invalid_credentials"}
    assert COOKIE_NAME not in client.cookies


def test_me_without_a_session_is_401(client):
    res = client.get("/api/auth/me")
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "not_signed_in"


def test_a_made_up_token_is_not_signed_in(client):
    register(client)
    client.cookies.set(COOKIE_NAME, "made-up-token")
    assert client.get("/api/auth/me").status_code == 401


def test_logout_ends_the_session_on_the_server(client, session):
    register(client)
    token = client.cookies[COOKIE_NAME]

    res = client.post("/api/auth/logout")
    assert res.status_code == 204
    assert client.get("/api/auth/me").status_code == 401

    # The old token no longer works even if the browser kept it.
    client.cookies.set(COOKIE_NAME, token)
    assert client.get("/api/auth/me").status_code == 401
    assert session.scalar(select(AuthSession)) is None


def test_logout_when_signed_out_is_fine(client):
    assert client.post("/api/auth/logout").status_code == 204


def test_only_a_hash_of_the_token_is_stored(client, session):
    register(client)
    token = client.cookies[COOKIE_NAME]
    stored = session.scalar(select(AuthSession))
    assert stored.token_hash != token
    assert len(stored.token_hash) == 64


def test_an_expired_session_is_not_signed_in(client, session):
    register(client)
    session.execute(update(AuthSession).values(expires_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
    session.commit()
    assert client.get("/api/auth/me").status_code == 401


def test_signing_in_clears_only_that_accounts_expired_sessions(client, session):
    register(client, "alice")
    register(client, "bob")
    login(client, "alice")  # alice now has two sessions, bob one
    alice = session.scalar(select(User.id).where(User.username == "alice"))
    session.execute(update(AuthSession).values(expires_at=datetime.now(timezone.utc) - timedelta(minutes=1)))
    session.commit()

    login(client, "alice")
    session.expire_all()
    left = session.execute(select(AuthSession.user_id, AuthSession.expires_at)).all()
    assert [user_id for user_id, _ in left].count(alice) == 1  # just the new one
    assert len(left) == 2  # bob's expired session waits for his own sign-in


def test_each_sign_in_is_its_own_session(client, session):
    register(client)
    first = client.cookies[COOKIE_NAME]
    login(client)
    second = client.cookies[COOKIE_NAME]
    assert first != second

    # Signing out the second browser leaves the first signed in.
    client.post("/api/auth/logout")
    client.cookies.set(COOKIE_NAME, first)
    assert client.get("/api/auth/me").status_code == 200


# --- What other features use ---


def test_current_user_and_optional_user(client, db_engine):
    """A feature only adds Depends(current_user) or Depends(optional_user)."""
    feature = FastAPI()
    feature.state.engine = db_engine

    @feature.get("/whoami")
    def whoami(user: User = Depends(current_user)) -> dict:
        return {"username": user.username}

    @feature.get("/maybe")
    def maybe(user: User | None = Depends(optional_user)) -> dict:
        return {"username": user.username if user else None}

    with TestClient(feature) as other:
        assert other.get("/whoami").status_code == 401
        assert other.get("/maybe").json() == {"username": None}

        register(client)
        other.cookies.set(COOKIE_NAME, client.cookies[COOKIE_NAME])
        assert other.get("/whoami").json() == {"username": "alice"}
        assert other.get("/maybe").json() == {"username": "alice"}


# --- The first prototype's users table ---


def _start_app(engine):
    configured = app.state.engine
    app.state.engine = engine
    try:
        with TestClient(app):  # runs the lifespan: legacy check, then create_all
            pass
    finally:
        app.state.engine = configured


def _old_schema(engine):
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(255) NOT NULL UNIQUE, created_at DATETIME)"))
        conn.execute(text("CREATE TABLE profiles (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), skills JSON)"))
        conn.execute(text("CREATE TABLE search_logs (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), role VARCHAR(255), location VARCHAR(255), remote BOOLEAN, result_count INTEGER, created_at DATETIME)"))
        conn.execute(text("INSERT INTO search_logs (role, location, remote, result_count) VALUES ('swe', 'Columbus', 0, 3)"))


def test_an_empty_old_users_table_is_replaced(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    _old_schema(engine)
    try:
        _start_app(engine)
        inspector = inspect(engine)
        assert "username" in {c["name"] for c in inspector.get_columns("users")}
        assert "skills" not in {c["name"] for c in inspector.get_columns("profiles")}  # the new one
        assert "auth_sessions" in inspector.get_table_names()
        with engine.connect() as conn:  # other tables keep their rows
            assert conn.execute(text("SELECT COUNT(*) FROM search_logs")).scalar() == 1
    finally:
        engine.dispose()


def test_an_old_users_table_with_rows_stops_startup(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    _old_schema(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO users (email) VALUES ('someone@example.com')"))
    try:
        with pytest.raises(LegacyTableError):
            _start_app(engine)
        with engine.connect() as conn:  # nothing was dropped
            assert conn.execute(text("SELECT COUNT(*) FROM users")).scalar() == 1
    finally:
        engine.dispose()


def test_a_current_database_is_left_alone(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'new.db'}")
    try:
        _start_app(engine)
        with engine.begin() as conn:
            conn.execute(text("INSERT INTO users (username, password_hash, created_at) VALUES ('bob', 'x', CURRENT_TIMESTAMP)"))
        _start_app(engine)
        with engine.connect() as conn:
            assert conn.execute(text("SELECT username FROM users")).scalar() == "bob"
    finally:
        engine.dispose()


def test_accounts_from_before_names_get_the_column_and_keep_their_rows(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'accounts.db'}")
    try:
        with engine.begin() as conn:  # the users table as it was before sign-up asked for a name
            conn.execute(text(
                "CREATE TABLE users (id INTEGER PRIMARY KEY, username VARCHAR(30) UNIQUE, "
                "password_hash VARCHAR(255), email VARCHAR(255), created_at DATETIME)"
            ))
            conn.execute(text("INSERT INTO users (username, password_hash, created_at) VALUES ('bob', 'x', CURRENT_TIMESTAMP)"))
        _start_app(engine)
        with engine.connect() as conn:
            assert conn.execute(text("SELECT username, name FROM users")).one() == ("bob", None)
    finally:
        engine.dispose()
