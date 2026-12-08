"""Notifications: telling members about replies and Helpful votes (Discourse's, simplified).

- replied: someone replied in a topic you wrote.
- replied_to_you: someone answered one of your replies (reply_to). If you also wrote the
  topic, you get only this one for that reply.
- helpful: someone marked your topic Helpful. Votes are anonymous, so no name is kept.

Nobody is told about their own doings. While a notification is unread, more of the same
kind about the same topic add to its count instead of making new rows. Opening the topic,
or Mark all read, reads them. Deleting a topic deletes its notifications.
"""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.community.models import CommunityComment, CommunityNotification, CommunityPost
from app.db import get_db
from app.schemas import NotificationItem

router = APIRouter(prefix="/api/community", tags=["community"])

Kind = Literal["replied", "replied_to_you", "helpful"]
SHOWN = 30


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _utc(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)  # SQLite gives naive UTC back


def _notify(db: Session, user_id: int, kind: Kind, post_id: int, comment_id: int | None, actor: str) -> None:
    """Adds to the user's unread notification of this kind about this topic, or makes one.
    The caller commits."""
    row = db.scalar(
        select(CommunityNotification).where(
            CommunityNotification.user_id == user_id,
            CommunityNotification.kind == kind,
            CommunityNotification.post_id == post_id,
            CommunityNotification.read.is_(False),
        )
    )
    if row is None:
        db.add(CommunityNotification(user_id=user_id, kind=kind, post_id=post_id, comment_id=comment_id, actor=actor))
        return
    row.count += 1
    row.actor = actor  # the latest; comment_id stays the first, where reading starts
    row.updated_at = _now()


def on_reply(db: Session, post: CommunityPost, comment: CommunityComment) -> None:
    """Tells the author of the answered reply, and the topic's author, about a new reply."""
    told: set[int] = {comment.user_id}  # never yourself
    if comment.reply_to_id is not None:
        answered = db.get(CommunityComment, comment.reply_to_id)
        if answered is not None and answered.user_id not in told:
            _notify(db, answered.user_id, "replied_to_you", post.id, comment.id, comment.author_label)
            told.add(answered.user_id)
    if post.user_id not in told:
        _notify(db, post.user_id, "replied", post.id, comment.id, comment.author_label)


def on_helpful(db: Session, post: CommunityPost, voter: User) -> None:
    if post.user_id != voter.id:
        _notify(db, post.user_id, "helpful", post.id, None, "")


def read_for_post(db: Session, user: User, post_id: int) -> None:
    """Opening a topic reads its notifications. The caller commits."""
    db.execute(
        update(CommunityNotification)
        .where(CommunityNotification.user_id == user.id, CommunityNotification.post_id == post_id)
        .values(read=True)
    )


def _visible(user: User):
    return (
        select(CommunityNotification, CommunityPost.title)
        .join(CommunityPost, CommunityPost.id == CommunityNotification.post_id)
        .where(CommunityNotification.user_id == user.id, CommunityPost.hidden.is_(False))
    )


def unread_count(db: Session, user: User) -> int:
    query = _visible(user).where(CommunityNotification.read.is_(False))
    return db.scalar(select(func.count()).select_from(query.subquery())) or 0


@router.get("/notifications", response_model=list[NotificationItem])
def list_notifications(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[NotificationItem]:
    """The signed-in user's latest notifications, newest first (hidden topics left out)."""
    rows = db.execute(
        _visible(user).order_by(CommunityNotification.updated_at.desc(), CommunityNotification.id.desc()).limit(SHOWN)
    )
    return [
        NotificationItem(
            id=n.id,
            kind=n.kind,
            post_id=n.post_id,
            post_title=title,
            comment_id=n.comment_id,
            actor=n.actor or None,
            count=n.count,
            read=n.read,
            at=_utc(n.updated_at),
        )
        for n, title in rows
    ]


@router.post("/notifications/read", status_code=204)
def read_all(user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Mark all read."""
    db.execute(update(CommunityNotification).where(CommunityNotification.user_id == user.id).values(read=True))
    db.commit()
