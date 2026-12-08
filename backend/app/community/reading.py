"""What is new and unread for one account (like Discourse's New and Unread, simplified).

- Tracked: posts the account wrote or replied to. Nothing to set up by hand.
- Unread: in a tracked post, visible replies by others newer than the last one it saw.
- New: posts from the last NEW_DAYS by someone else that it has never opened.
- Read: posts it has opened.

Opening a post, posting it or replying marks everything up to the newest reply as seen;
how long someone looked isn't measured.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.auth.models import User
from app.community.models import CommunityComment, CommunityPost, CommunityRead

NEW_DAYS = 2


@dataclass(frozen=True)
class Marks:
    new: bool = False
    unread: int = 0
    read: bool = False


NONE = Marks()


def _utc(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)  # SQLite gives naive UTC back


def mark_read(db: Session, user: User, post_id: int) -> None:
    """Records that `user` has seen `post_id` up to its newest reply. The caller commits."""
    newest = db.scalar(select(func.max(CommunityComment.id)).where(CommunityComment.post_id == post_id)) or 0
    row = db.get(CommunityRead, (user.id, post_id))
    if row is None:
        db.add(CommunityRead(user_id=user.id, post_id=post_id, last_read_comment_id=newest))
    else:
        row.last_read_comment_id = max(row.last_read_comment_id, newest)
        row.last_visited_at = datetime.now(timezone.utc)


def tracked_ids(user: User):
    """A query for the ids of the posts `user` wrote or replied to."""
    wrote = select(CommunityPost.id).where(CommunityPost.user_id == user.id)
    replied = select(CommunityComment.post_id).where(CommunityComment.user_id == user.id)
    return wrote.union(replied)


def _unread_counts(user: User):
    """A query of (post_id, unread replies) for the user's tracked posts that have any."""
    seen = CommunityRead
    return (
        select(CommunityComment.post_id, func.count().label("unread"))
        .join(seen, and_(seen.post_id == CommunityComment.post_id, seen.user_id == user.id), isouter=True)
        .where(
            CommunityComment.post_id.in_(tracked_ids(user)),
            CommunityComment.hidden.is_(False),
            CommunityComment.user_id != user.id,
            CommunityComment.id > func.coalesce(seen.last_read_comment_id, 0),
        )
        .group_by(CommunityComment.post_id)
    )


def unread_post_ids(db: Session, user: User) -> list[int]:
    """Visible posts with unread replies for `user`."""
    counts = _unread_counts(user).subquery()
    return list(
        db.scalars(
            select(CommunityPost.id)
            .join(counts, counts.c.post_id == CommunityPost.id)
            .where(CommunityPost.hidden.is_(False))
        )
    )


def marks(db: Session, user: User | None, posts: list[CommunityPost]) -> dict[int, Marks]:
    """New / unread / read for each post, for `user` (no marks when signed out)."""
    if user is None or not posts:
        return {p.id: NONE for p in posts}
    ids = [p.id for p in posts]
    seen = set(db.scalars(select(CommunityRead.post_id).where(CommunityRead.user_id == user.id, CommunityRead.post_id.in_(ids))))
    unread = dict(db.execute(_unread_counts(user).where(CommunityComment.post_id.in_(ids))).all())
    new_since = datetime.now(timezone.utc) - timedelta(days=NEW_DAYS)
    return {
        p.id: Marks(
            new=p.id not in seen and p.user_id != user.id and _utc(p.created_at) >= new_since,
            unread=unread.get(p.id, 0),
            read=p.id in seen,
        )
        for p in posts
    }


def in_my_topics(user: User):
    """A filter for posts `user` wrote or replied to."""
    return or_(CommunityPost.user_id == user.id, CommunityPost.id.in_(select(CommunityComment.post_id).where(CommunityComment.user_id == user.id)))
