"""Server-side sessions: the browser holds a random token in an HttpOnly cookie."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth.models import AuthSession, User

COOKIE_NAME = "session"
SESSION_LIFETIME = timedelta(days=30)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii", errors="replace")).hexdigest()


def start_session(db: Session, user: User) -> str:
    """Saves a new session for `user` and returns the token for the cookie. The user's
    expired sessions are deleted on the way, so they don't pile up."""
    now = datetime.now(timezone.utc)
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id, AuthSession.expires_at <= now))
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(token_hash=_hash(token), user_id=user.id, expires_at=now + SESSION_LIFETIME))
    db.commit()
    return token


def user_for_token(db: Session, token: str) -> User | None:
    """The signed-in user, or None for an unknown or expired token."""
    now = datetime.now(timezone.utc)
    return db.scalar(
        select(User)
        .join(AuthSession, AuthSession.user_id == User.id)
        .where(AuthSession.token_hash == _hash(token), AuthSession.expires_at > now)
    )


def end_session(db: Session, token: str) -> None:
    db.execute(delete(AuthSession).where(AuthSession.token_hash == _hash(token)))
    db.commit()
