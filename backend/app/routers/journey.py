"""My Journey: the Daily Check-in (top bar), and the profile's badges and weekly recap.

A check-in is one tap a day. Counts add up by month and never reset; a missed day costs
nothing. The calendar also marks the days the account practised, read from the interview
and coding sessions (this module only reads those tables).
"""

import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.journey_summary import summarize
from app.models import CodingSessionRecord, InterviewSessionRecord, JourneyCheckIn
from app.schemas import CheckInRequest, CheckInResult, JourneyDay, JourneyMonth, JourneySummary

router = APIRouter(prefix="/api/journey", tags=["journey"])

# Every time zone's "today" is within a day of UTC's, so this accepts today anywhere and
# nothing earlier: a missed day can't be checked in later.
CHECK_IN_WINDOW = timedelta(days=1)


def _utc(at: datetime) -> datetime:
    # SQLite gives naive datetimes back; they're stored in UTC.
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


@router.post("/checkins", response_model=CheckInResult)
def check_in(
    body: CheckInRequest, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> CheckInResult:
    """Checks the account in for `day`, its own date today. Checking in twice is fine (200)."""
    if abs(body.day - datetime.now(timezone.utc).date()) > CHECK_IN_WINDOW:
        raise HTTPException(status_code=422, detail="Only today can be checked in.")
    exists = select(JourneyCheckIn).where(JourneyCheckIn.user_id == user.id, JourneyCheckIn.day == body.day)
    if db.scalar(exists) is not None:
        return CheckInResult(day=body.day, already_checked_in=True)
    db.add(JourneyCheckIn(user_id=user.id, day=body.day))
    try:
        db.commit()
    except IntegrityError:  # the same check-in arrived twice at once
        db.rollback()
        return CheckInResult(day=body.day, already_checked_in=True)
    response.status_code = 201
    return CheckInResult(day=body.day, already_checked_in=False)


@router.get("/days", response_model=JourneyMonth)
def journey_days(
    month: Annotated[str, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")],
    tz: Annotated[str, Query(max_length=64)],
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> JourneyMonth:
    """One month (YYYY-MM) of the account's check-ins, and how many practice interviews it
    started each day. `tz` is the browser's IANA time zone, which decides the day a
    practice session falls on, as on the profile's activity chart."""
    zone = _zone(tz)
    year, mon = (int(part) for part in month.split("-"))
    first = date(year, mon, 1)
    last = date(year, mon, calendar.monthrange(year, mon)[1])

    checked = set(
        db.scalars(
            select(JourneyCheckIn.day).where(
                JourneyCheckIn.user_id == user.id, JourneyCheckIn.day >= first, JourneyCheckIn.day <= last
            )
        )
    )
    total = db.scalar(select(func.count()).select_from(JourneyCheckIn).where(JourneyCheckIn.user_id == user.id))

    # Times are compared in Python, as elsewhere: SQLite hands them back without a zone.
    practice: dict[date, int] = {}
    for model in (InterviewSessionRecord, CodingSessionRecord):
        for at in db.scalars(select(model.created_at).where(model.user_id == user.id)):
            day = _utc(at).astimezone(zone).date()
            if first <= day <= last:
                practice[day] = practice.get(day, 0) + 1

    days = [first + timedelta(days=i) for i in range((last - first).days + 1)]
    return JourneyMonth(
        month=month,
        days=[JourneyDay(day=d, checked_in=d in checked, practice=practice.get(d, 0)) for d in days],
        checked_in=len(checked),
        total_checked_in=total or 0,
    )


def _zone(tz: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(status_code=422, detail=f"Unknown time zone: {tz}")


@router.get("/summary", response_model=JourneySummary)
def journey_summary(
    tz: Annotated[str, Query(max_length=64)], user: User = Depends(current_user), db: Session = Depends(get_db)
) -> JourneySummary:
    """The account's twelve badges (earned or not, with progress) and this week against last,
    weeks starting Monday in the browser's IANA time zone `tz`. Reads only; stores nothing."""
    return summarize(db, user.id, _zone(tz))
