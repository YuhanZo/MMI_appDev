"""/api/auth: sign up, sign in, sign out, and who is signed in."""

import re

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.auth.passwords import DUMMY_HASH, hash_password, needs_rehash, verify_password
from app.auth.sessions import COOKIE_NAME, SESSION_LIFETIME, end_session, start_session
from app.avatars import avatar_url
from app.config import settings
from app.db import get_db
from app.schemas import AuthCredentials, AuthUser

router = APIRouter(prefix="/api/auth", tags=["auth"])

USERNAME_RE = re.compile(r"^[a-z0-9_-]{3,30}$")
MIN_PASSWORD, MAX_PASSWORD = 8, 128


def _bad(status: int, message: str, code: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"message": message, "code": code})


def _username(raw: str) -> str:
    """Usernames are case-insensitive: "Alice" and "alice" are the same account."""
    return raw.strip().lower()


def _sign_in(response: Response, db: Session, user: User) -> AuthUser:
    response.set_cookie(
        COOKIE_NAME,
        start_session(db, user),
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,  # page scripts can't read it
        samesite=settings.session_cookie_samesite,
        secure=settings.session_cookie_secure,
        path="/",
    )
    return account(db, user)


def account(db: Session, user: User) -> AuthUser:
    return AuthUser(id=user.id, username=user.username, name=user.name, avatar_url=avatar_url(db, user.id))


@router.post("/register", response_model=AuthUser, status_code=201)
def register(creds: AuthCredentials, response: Response, db: Session = Depends(get_db)) -> AuthUser:
    """Creates an account and signs it in."""
    username = _username(creds.username)
    if not USERNAME_RE.fullmatch(username):
        raise _bad(422, "Usernames are 3-30 characters: letters, numbers, _ and -.", "invalid_username")
    if not MIN_PASSWORD <= len(creds.password) <= MAX_PASSWORD:
        raise _bad(422, f"Passwords are {MIN_PASSWORD}-{MAX_PASSWORD} characters.", "invalid_password")
    if db.scalar(select(User.id).where(User.username == username)) is not None:
        raise _bad(409, "That username is taken.", "username_taken")

    name = (creds.name or "").strip() or None
    user = User(username=username, password_hash=hash_password(creds.password), name=name)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # someone took it between the check and the insert
        db.rollback()
        raise _bad(409, "That username is taken.", "username_taken") from None
    return _sign_in(response, db, user)


@router.post("/login", response_model=AuthUser)
def login(creds: AuthCredentials, response: Response, db: Session = Depends(get_db)) -> AuthUser:
    user = db.scalar(select(User).where(User.username == _username(creds.username)))
    # Hash even for an unknown username, so timing doesn't reveal which ones exist.
    password_ok = verify_password(creds.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not password_ok:
        raise _bad(401, "Incorrect username or password.", "invalid_credentials")
    if needs_rehash(user.password_hash):  # saved by the commit in _sign_in
        user.password_hash = hash_password(creds.password)
    return _sign_in(response, db, user)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)) -> None:
    """Ends this browser's session. Fine to call when already signed out."""
    token = request.cookies.get(COOKIE_NAME)
    if token:
        end_session(db, token)
    response.delete_cookie(
        COOKIE_NAME,
        path="/",
        httponly=True,
        samesite=settings.session_cookie_samesite,
        secure=settings.session_cookie_secure,
    )


@router.get("/me", response_model=AuthUser)
def me(user: User = Depends(current_user), db: Session = Depends(get_db)) -> AuthUser:
    """The signed-in user; 401 `not_signed_in` if nobody is."""
    return account(db, user)
