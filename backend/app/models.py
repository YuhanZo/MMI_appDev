from datetime import date, datetime, timezone

from uuid import uuid4

from sqlalchemy import JSON, Date, DateTime, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _now() -> datetime:
    return datetime.now(timezone.utc)


class SearchLog(Base):
    """One job search. Kept so we can report real usage back to Aivana later."""

    __tablename__ = "search_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    # The account that searched (app.auth.models.User); not filled in yet.
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    role: Mapped[str] = mapped_column(String(255))
    location: Mapped[str] = mapped_column(String(255))
    remote: Mapped[bool] = mapped_column(default=False)
    result_count: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ProfileRecord(Base):
    """One account's Profile page (schemas.CareerProfile), stored as JSON."""

    __tablename__ = "profiles"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    data: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class AvatarRecord(Base):
    """An account's profile photo: a small square image, already cropped by the browser."""

    __tablename__ = "avatars"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    image: Mapped[bytes] = mapped_column(LargeBinary)
    content_type: Mapped[str] = mapped_column(String(20))  # image/png | image/jpeg | image/webp
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class SavedJobRecord(Base):
    """A job one account saved (schemas.Job, stored whole as JSON)."""

    __tablename__ = "saved_jobs"
    __table_args__ = (UniqueConstraint("user_id", "job_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[str] = mapped_column(String(512))
    job: Mapped[dict] = mapped_column(JSON)
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class InterviewSessionRecord(Base):
    __tablename__ = "interview_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    # The account that practiced (app.auth.models.User). Null only for interviews from
    # before accounts, which nobody sees.
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    company: Mapped[str] = mapped_column(String(255))
    position: Mapped[str] = mapped_column(String(255))
    mode: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="active")
    current_question_index: Mapped[int] = mapped_column(default=0)
    summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    turns: Mapped[list["InterviewTurn"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="InterviewTurn.question_index",
    )
    context: Mapped["InterviewSessionContext | None"] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        uselist=False,
        single_parent=True,
    )


class InterviewSessionContext(Base):
    """Immutable resume snapshot for one resume-aware interview session."""

    __tablename__ = "interview_session_contexts"

    session_id: Mapped[str] = mapped_column(
        ForeignKey("interview_sessions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    resume_text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    session: Mapped[InterviewSessionRecord] = relationship(back_populates="context")


class InterviewTurn(Base):
    __tablename__ = "interview_turns"
    __table_args__ = (UniqueConstraint("session_id", "question_index"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("interview_sessions.id"), index=True)
    question_index: Mapped[int]
    question: Mapped[str] = mapped_column(Text)
    question_type: Mapped[str] = mapped_column(String(20))
    answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer_type: Mapped[str | None] = mapped_column(String(20), nullable=True)
    language: Mapped[str | None] = mapped_column(String(100), nullable=True)
    feedback: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    score: Mapped[int | None] = mapped_column(nullable=True)

    session: Mapped[InterviewSessionRecord] = relationship(back_populates="turns")


class CodingSessionRecord(Base):
    """One coding interview: a problem, the editor's latest code and the chat."""

    __tablename__ = "coding_sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)  # as above
    problem_id: Mapped[str] = mapped_column(String(64))
    language: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | completed
    code: Mapped[str] = mapped_column(Text, default="")
    feedback: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # Set while one request is waiting on the AI, so a second one can't also call it
    # (double cost, duplicate replies). Expires on its own if that request dies.
    busy_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    messages: Mapped[list["CodingMessageRecord"]] = relationship(
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="CodingMessageRecord.id",
    )


class CodingMessageRecord(Base):
    __tablename__ = "coding_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(ForeignKey("coding_sessions.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # interviewer | candidate
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    session: Mapped[CodingSessionRecord] = relationship(back_populates="messages")


class JourneyCheckIn(Base):
    """A day an account checked in on its profile (the Daily Check-in card). `day` is the
    account's own calendar date, as its browser saw it."""

    __tablename__ = "journey_checkins"
    __table_args__ = (UniqueConstraint("user_id", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ApplicationRecord(Base):
    """A job application one account tracks by hand (the Applications page)."""

    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    company: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default="wishlist")
    applied_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    link: Mapped[str] = mapped_column(String(2048), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # null: not pinned
    # Its place in the list the student arranged by dragging (lower first); null until they first do.
    position: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class ResumeVersionRecord(Base):
    """A snapshot of an account's resume text (the Resume Studio's history). The resume in
    use is still the profile's resume_text; each change to it is kept here."""

    __tablename__ = "resume_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(Text)
    file_name: Mapped[str] = mapped_column(String(255), default="")
    source: Mapped[str] = mapped_column(String(20))  # upload | edit | restore
    note: Mapped[str] = mapped_column(String(120), default="")
    # The uploaded PDF, kept with upload versions (others point at the one they came from).
    pdf: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    pdf_version_id: Mapped[int | None] = mapped_column(nullable=True)  # the version whose PDF this one shows
    # The editor's Typst source, for versions saved from the editor (so they can be edited again).
    typst_source: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ResumeCurrentRecord(Base):
    """Which resume version an account is using. The text in use is still the profile's
    resume_text; this says which version it came from, so using an earlier version needs
    no copy of it."""

    __tablename__ = "resume_current"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    version_id: Mapped[int] = mapped_column()


class ResumeSourceRecord(Base):
    """An account's Typst resume draft from the Resume Studio's editor. Only the source is
    kept: the browser compiles it, and a PDF saved from it becomes a resume version."""

    __tablename__ = "resume_sources"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    source: Mapped[str] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


class ResumeChatMessageRecord(Base):
    """One message in an account's conversation with Aivana about its resume."""

    __tablename__ = "resume_chat_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    # Start over hides the conversation; the messages stay, so they still count toward the day.
    cleared: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class BenchmarkUseRecord(Base):
    """One Benchmark comparison (an Aivana call and a baseline call), for the daily limit."""

    __tablename__ = "benchmark_uses"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ResumeEditUseRecord(Base):
    """One AI edit of the editor's draft (an Aivana call), so it counts toward the AI
    Mentor's daily limit alongside the messages."""

    __tablename__ = "resume_edit_uses"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ResumeChatState(Base):
    """Whether an account's resume conversation is waiting on Aivana, so only one message
    goes at a time (claimed with one atomic UPDATE, as coding interviews are)."""

    __tablename__ = "resume_chats"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    busy_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
