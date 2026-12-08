from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class CommunityPost(Base):
    __tablename__ = "community_posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    section: Mapped[str] = mapped_column(String(20), index=True)  # interview | question | offer | resume | visa | life
    title: Mapped[str] = mapped_column(String(150))  # the body's first line
    body: Mapped[str] = mapped_column(Text)
    # Who the author was shown as when they posted (see identity.py): their username or "Anonymous".
    author_label: Mapped[str] = mapped_column(String(200))
    # Kept on the post so lists can sort by them without counting every time.
    vote_count: Mapped[int] = mapped_column(Integer, default=0)
    comment_count: Mapped[int] = mapped_column(Integer, default=0)
    view_count: Mapped[int] = mapped_column(Integer, default=0)
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)  # first in Latest (set by moderators)
    # A good post, chosen by moderators. A database default too, as rows may be added without it.
    featured: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # When it was posted or last replied to: what Latest sorts by.
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)

    # Deleting a post deletes these too (SQLite doesn't enforce ON DELETE by default).
    comment_rows: Mapped[list["CommunityComment"]] = relationship(cascade="all, delete-orphan")
    vote_rows: Mapped[list["CommunityVote"]] = relationship(cascade="all, delete-orphan")
    report_rows: Mapped[list["CommunityReport"]] = relationship(cascade="all, delete-orphan")
    read_rows: Mapped[list["CommunityRead"]] = relationship(cascade="all, delete-orphan")
    notification_rows: Mapped[list["CommunityNotification"]] = relationship(cascade="all, delete-orphan")


class CommunityComment(Base):
    __tablename__ = "community_comments"

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    body: Mapped[str] = mapped_column(Text)
    author_label: Mapped[str] = mapped_column(String(200))  # as on posts
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # The reply this one answers, in the same post, if any. No foreign key: once that reply
    # is deleted the id stays, so this one can still say it answered a removed reply.
    reply_to_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    report_rows: Mapped[list["CommunityReport"]] = relationship(cascade="all, delete-orphan")


class CommunityVote(Base):
    """One account finding one post helpful."""

    __tablename__ = "community_votes"

    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class CommunityReport(Base):
    """Someone flagging a post or a reply (exactly one of post_id, comment_id) for moderators."""

    __tablename__ = "community_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)  # who reported
    post_id: Mapped[int | None] = mapped_column(ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=True, index=True)
    comment_id: Mapped[int | None] = mapped_column(
        ForeignKey("community_comments.id", ondelete="CASCADE"), nullable=True, index=True
    )
    reason: Mapped[str] = mapped_column(String(30))  # confidential | spam | harassment | other
    note: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | hidden | dismissed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class CommunityRead(Base):
    """How far one account has read one post: the newest reply it had seen, and when.

    Written when the account opens the post, posts it or replies to it. A post it wrote
    or replied to is "tracked": replies by others after last_read_comment_id are unread.
    """

    __tablename__ = "community_reads"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id", ondelete="CASCADE"), primary_key=True, index=True)
    last_read_comment_id: Mapped[int] = mapped_column(Integer, default=0)  # 0: no replies seen yet
    last_visited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class CommunityNotification(Base):
    """Something that happened for one account: replies to its topic, a reply to one of its
    replies, or Helpful on its topic. Repeats about the same topic, while unread, are merged
    into one row with a count (like Discourse)."""

    __tablename__ = "community_notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)  # who is told
    kind: Mapped[str] = mapped_column(String(20))  # replied | replied_to_you | helpful
    post_id: Mapped[int] = mapped_column(ForeignKey("community_posts.id", ondelete="CASCADE"), index=True)
    # The first reply it is about (no foreign key: the reply may be deleted later).
    comment_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actor: Mapped[str] = mapped_column(String(200), default="")  # the latest replier's label; "" for Helpful
    count: Mapped[int] = mapped_column(Integer, default=1)
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
