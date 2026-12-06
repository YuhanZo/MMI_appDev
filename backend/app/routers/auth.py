from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import check_password, current_user, end_session, hash_password, start_session
from app.db import get_db
from app.models import User
from app.schemas import Account, LoginRequest, RegisterRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _account(user: User) -> Account:
    return Account(id=user.id, name=user.name, email=user.email)


def _email_taken() -> HTTPException:
    return HTTPException(
        status_code=409,
        detail={"message": "An account with this email already exists. Sign in instead.", "code": "email_taken"},
    )


@router.post("/register", response_model=Account, status_code=201)
def register(req: RegisterRequest, response: Response, db: Session = Depends(get_db)) -> Account:
    """Creates an account and signs it in on this browser."""
    if db.scalar(select(User.id).where(User.email == req.email)) is not None:
        raise _email_taken()
    user = User(email=req.email, name=req.name, password_hash=hash_password(req.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # someone registered the same email a moment ago
        db.rollback()
        raise _email_taken() from None
    start_session(db, user, response)
    return _account(user)


@router.post("/login", response_model=Account)
def login(req: LoginRequest, response: Response, db: Session = Depends(get_db)) -> Account:
    user = db.scalar(select(User).where(User.email == req.email))
    # One message for a wrong email and a wrong password, so the form doesn't reveal
    # which emails have accounts.
    if not check_password(db, user, req.password):
        raise HTTPException(
            status_code=401,
            detail={"message": "That email and password don't match an account.", "code": "bad_credentials"},
        )
    start_session(db, user, response)
    return _account(user)


@router.post("/logout", status_code=204)
def logout(request: Request, db: Session = Depends(get_db)) -> Response:
    response = Response(status_code=204)
    end_session(db, request, response)
    return response


@router.get("/me", response_model=Account)
def me(user: User = Depends(current_user)) -> Account:
    """Who is signed in on this browser; 401 if nobody is. The frontend calls this on load."""
    return _account(user)