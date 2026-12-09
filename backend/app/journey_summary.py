"""Badges and the weekly recap on the profile, worked out from what the account has done.

Only reads: practice interviews, coding interviews, check-ins, applications and community
topics. Nothing is stored; each badge's day is when the data shows it was first reached.
An interview counts on the day it was started, as on the activity chart and in the album
(a session's last change can come much later, e.g. when its summary is written).
Applications keep only their current status, so the day a status badge (got_the_call,
offer) was earned is that application's last change.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from statistics import mean
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.community.models import CommunityPost
from app.models import ApplicationRecord, CodingSessionRecord, InterviewSessionRecord, JourneyCheckIn
from app.schemas import Badge, JourneySummary, WeekStats

QUESTIONS_PER_SESSION = 5
GOLD = 8  # an average at least this high is a gold card, as in the album


def _utc(at: datetime) -> datetime:
    # SQLite gives naive datetimes back; they're stored in UTC.
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


@dataclass
class Finished:
    """One finished practice interview: when it was started, which kind, and its answers' scores."""

    at: datetime
    mode: str  # behavioral | technical | coding
    scores: list[int]

    @property
    def average(self) -> float | None:
        return mean(self.scores) if self.scores else None


def finished_interviews(db: Session, user_id: int) -> list[Finished]:
    """Every finished interview, oldest first."""
    done = []
    for record in db.scalars(select(InterviewSessionRecord).where(InterviewSessionRecord.user_id == user_id)):
        if record.current_question_index >= QUESTIONS_PER_SESSION:
            scores = [t.score for t in record.turns if t.answer is not None and t.score is not None]
            done.append(Finished(_utc(record.created_at), record.mode, scores))
    for coding in db.scalars(select(CodingSessionRecord).where(CodingSessionRecord.user_id == user_id)):
        if coding.status == "completed":
            overall = (coding.feedback or {}).get("overall")
            done.append(Finished(_utc(coding.created_at), "coding", [overall] if overall else []))
    return sorted(done, key=lambda f: f.at)


def _nth(days: Iterable[date], n: int) -> date | None:
    ordered = sorted(days)
    return ordered[n - 1] if len(ordered) >= n else None


def badges(
    finished: list[Finished],
    check_ins: list[date],
    applications: list[ApplicationRecord],
    first_post_at: datetime | None,
    zone: ZoneInfo,
    today: date,
) -> list[Badge]:
    local = lambda at: at.astimezone(zone).date()  # noqa: E731

    def count_badge(badge_id, moments: list[datetime], goal: int) -> Badge:
        moments = sorted(moments)
        earned = local(moments[goal - 1]) if len(moments) >= goal else None
        return Badge(id=badge_id, earned_on=earned, progress=min(len(moments), goal), goal=goal)

    gold = [f.at for f in finished if (f.average or 0) >= GOLD]
    first_by_mode = {}
    for f in finished:
        first_by_mode.setdefault(f.mode, f.at)
    all_modes = {"behavioral", "technical", "coding"}
    perfect = [f.at for f in finished if 10 in f.scores]
    best = max((s for f in finished for s in f.scores), default=0)

    this_month = [d for d in check_ins if (d.year, d.month) == (today.year, today.month)]
    by_month: dict[tuple[int, int], list[date]] = {}
    for d in check_ins:
        by_month.setdefault((d.year, d.month), []).append(d)
    habit_days = [_nth(days, 7) for days in by_month.values() if len(days) >= 7]

    called = [_utc(a.updated_at) for a in applications if a.status in ("interview", "offer")]
    offers = [_utc(a.updated_at) for a in applications if a.status == "offer"]

    return [
        count_badge("first_steps", [f.at for f in finished], 1),
        count_badge("ten_down", [f.at for f in finished], 10),
        count_badge("gold_standard", gold, 1),
        Badge(
            id="all_rounder",
            earned_on=local(max(first_by_mode.values())) if all_modes <= first_by_mode.keys() else None,
            progress=len(all_modes & first_by_mode.keys()),
            goal=3,
        ),
        Badge(id="perfect_answer", earned_on=local(min(perfect)) if perfect else None, progress=best, goal=10),
        Badge(id="week_of_habit", earned_on=min(habit_days) if habit_days else None, progress=min(len(this_month), 7), goal=7),
        Badge(id="thirty_days", earned_on=_nth(check_ins, 30), progress=min(len(check_ins), 30), goal=30),
        count_badge("first_application", [_utc(a.created_at) for a in applications], 1),
        count_badge("ten_applications", [_utc(a.created_at) for a in applications], 10),
        count_badge("got_the_call", called, 1),
        count_badge("offer", offers, 1),
        Badge(id="first_post", earned_on=local(first_post_at) if first_post_at else None, progress=1 if first_post_at else 0, goal=1),
    ]


def week_stats(
    finished: list[Finished], check_ins: list[date], applications: list[ApplicationRecord], start: date, zone: ZoneInfo
) -> WeekStats:
    """What happened in the week starting on Monday `start`, in `zone`."""
    in_week = lambda at: start <= at.astimezone(zone).date() < start + timedelta(days=7)  # noqa: E731
    week = [f for f in finished if in_week(f.at)]
    scores = [s for f in week for s in f.scores]
    return WeekStats(
        interviews=len(week),
        average_score=round(mean(scores), 1) if scores else None,
        check_ins=sum(1 for d in check_ins if start <= d < start + timedelta(days=7)),
        applications=sum(1 for a in applications if in_week(_utc(a.created_at))),
    )


def summarize(db: Session, user_id: int, zone: ZoneInfo, now: datetime | None = None) -> JourneySummary:
    today = (now or datetime.now(timezone.utc)).astimezone(zone).date()
    monday = today - timedelta(days=today.weekday())
    finished = finished_interviews(db, user_id)
    check_ins = sorted(db.scalars(select(JourneyCheckIn.day).where(JourneyCheckIn.user_id == user_id)))
    applications = list(db.scalars(select(ApplicationRecord).where(ApplicationRecord.user_id == user_id)))
    first_post = db.scalar(
        select(CommunityPost.created_at).where(CommunityPost.user_id == user_id).order_by(CommunityPost.created_at).limit(1)
    )
    return JourneySummary(
        badges=badges(finished, check_ins, applications, _utc(first_post) if first_post else None, zone, today),
        this_week=week_stats(finished, check_ins, applications, monday, zone),
        last_week=week_stats(finished, check_ins, applications, monday - timedelta(days=7), zone),
    )
