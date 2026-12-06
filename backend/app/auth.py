"""Accounts and sign-in: password hashing, session cookies and the signed-in user.

A session is a random token kept in an httpOnly cookie, so page scripts can't read
it. The database stores only the token's SHA-256 hash: a leaked database can't be
used to sign in, and signing out (deleting the row) ends the session at once.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import User, UserSession

SESSION_COOKIE = "session"
SESSION_LIFETIME = timedelta(days=30)

_hasher = PasswordHasher()
# Checked against when the email is unknown, so a wrong email takes as long as a
# wrong password and response times don't reveal which emails have accounts.
_DUMMY_HASH = _hasher.hash("no-such-account")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _utc(at: datetime) -> datetime:
    # SQLite gives naive datetimes back; they're stored in UTC.
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def check_password(db: Session, user: User | None, password: str) -> bool:
    """True if `password` is the user's. Upgrades the stored hash when the library's
    recommended settings have changed since it was made."""
    try:
        _hasher.verify(user.password_hash if user else _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    if user is None:
        return False
    if _hasher.check_needs_rehash(user.password_hash):
        user.password_hash = _hasher.hash(password)
        db.commit()
    return True


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )


def start_session(db: Session, user: User, response: Response) -> None:
    """Signs the user in on this browser: a new session row and its cookie."""
    now = _now()
    db.execute(delete(UserSession).where(UserSession.user_id == user.id, UserSession.expires_at < now))
    token = secrets.token_urlsafe(32)
    db.add(UserSession(token_hash=_token_hash(token), user_id=user.id, expires_at=now + SESSION_LIFETIME))
    db.commit()
    _set_cookie(response, token)


def end_session(db: Session, request: Request, response: Response) -> None:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == _token_hash(token)))
        db.commit()
    response.delete_cookie(
        SESSION_COOKIE,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    """The signed-in user, or 401. Use as a dependency on anything that needs an account.

    FastAPI caches dependencies per request, so a router-level Depends(current_user)
    and an endpoint's own `user: User = Depends(current_user)` cost one lookup.
    """
    token = request.cookies.get(SESSION_COOKIE)
    session = db.get(UserSession, _token_hash(token)) if token else None
    if session is None or _utc(session.expires_at) <= _now():
        raise HTTPException(
            status_code=401,
            detail={"message": "Sign in to continue.", "code": "not_signed_in"},
        )
    return session.user