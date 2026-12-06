"""What other features use to find out who is signed in."""

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.auth.models import User
from app.auth.sessions import COOKIE_NAME, user_for_token
from app.db import get_db


def optional_user(request: Request, db: Session = Depends(get_db)) -> User | None:
    """The signed-in user, or None. For endpoints that also work signed out."""
    token = request.cookies.get(COOKIE_NAME)
    return user_for_token(db, token) if token else None


def current_user(user: User | None = Depends(optional_user)) -> User:
    """The signed-in user; 401 if nobody is signed in."""
    if user is None:
        raise HTTPException(status_code=401, detail={"message": "Sign in first.", "code": "not_signed_in"})
    return user
