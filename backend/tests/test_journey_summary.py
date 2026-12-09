"""The profile's badges and weekly recap (app.journey_summary, GET /api/journey/summary)."""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from app.auth.models import User
from app.community.models import CommunityPost
from app.journey_summary import summarize
from app.models import ApplicationRecord, CodingSessionRecord, InterviewSessionRecord, InterviewTurn, JourneyCheckIn

UTC = ZoneInfo("UTC")
NOW = datetime(2026, 12, 9, 15, 0, tzinfo=timezone.utc)  # a Wednesday; this week began Mon Dec 7


def at(day: str, hour: int = 12) -> datetime:
    return datetime.fromisoformat(day).replace(hour=hour, tzinfo=timezone.utc)


def user_id(session):
    return session.scalar(select(User.id).where(User.username == "student"))


def interview(session, uid, when, scores, mode="behavioral"):
    record = InterviewSessionRecord(
        user_id=uid, company="A", position="B", mode=mode, current_question_index=len(scores), created_at=when, updated_at=when
    )
    session.add(record)
    session.flush()
    for i in range(5):
        answered = i < len(scores)
        session.add(InterviewTurn(session_id=record.id, question_index=i, question="Q", question_type="general",
                                  answer="A" if answered else None, score=scores[i] if answered else None))


def coding(session, uid, when, overall):
    session.add(CodingSessionRecord(user_id=uid, problem_id="budget-pair", language="python", status="completed",
                                    feedback={"overall": overall}, created_at=when, updated_at=when))


def application(session, uid, when, status="applied", changed=None):
    session.add(ApplicationRecord(user_id=uid, company="C", role="R", status=status, created_at=when, updated_at=changed or when))


def by_id(summary):
    return {b.id: b for b in summary.badges}


def test_a_new_account_has_every_badge_locked(signed_in, session):
    summary = summarize(session, user_id(session), UTC, NOW)
    assert len(summary.badges) == 12
    assert all(b.earned_on is None for b in summary.badges)
    assert summary.this_week.model_dump() == {"interviews": 0, "average_score": None, "check_ins": 0, "applications": 0}


def test_practice_badges(signed_in, session):
    uid = user_id(session)
    interview(session, uid, at("2026-11-02"), [6, 7, 6, 7, 6])
    interview(session, uid, at("2026-11-05"), [8, 9, 8, 9, 10], mode="technical")  # gold, and a 10
    interview(session, uid, at("2026-11-06"), [9, 9])  # unfinished: counts for nothing
    coding(session, uid, at("2026-11-10"), 7)
    session.commit()

    b = by_id(summarize(session, uid, UTC, NOW))
    assert b["first_steps"].earned_on == date(2026, 11, 2)
    assert (b["ten_down"].earned_on, b["ten_down"].progress, b["ten_down"].goal) == (None, 3, 10)
    assert b["gold_standard"].earned_on == date(2026, 11, 5)
    assert (b["all_rounder"].earned_on, b["all_rounder"].progress) == (date(2026, 11, 10), 3)
    assert (b["perfect_answer"].earned_on, b["perfect_answer"].progress) == (date(2026, 11, 5), 10)


def test_habit_badges_count_check_in_days(signed_in, session):
    uid = user_id(session)
    days = [date(2026, 11, d) for d in range(1, 8)] + [date(2026, 12, 8)]
    session.add_all(JourneyCheckIn(user_id=uid, day=d) for d in days)
    session.commit()

    b = by_id(summarize(session, uid, UTC, NOW))
    assert b["week_of_habit"].earned_on == date(2026, 11, 7)  # the 7th of November's check-ins
    assert b["week_of_habit"].progress == 1  # this month so far
    assert (b["thirty_days"].earned_on, b["thirty_days"].progress) == (None, 8)


def test_job_hunt_and_community_badges(signed_in, session):
    uid = user_id(session)
    application(session, uid, at("2026-11-01"))
    application(session, uid, at("2026-11-03"), status="interview", changed=at("2026-11-20"))
    application(session, uid, at("2026-11-04"), status="offer", changed=at("2026-12-01"))
    session.add(CommunityPost(user_id=uid, section="question", title="Hi", body="Hi", author_label="student", created_at=at("2026-11-15")))
    session.commit()

    b = by_id(summarize(session, uid, UTC, NOW))
    assert b["first_application"].earned_on == date(2026, 11, 1)
    assert b["ten_applications"].progress == 3
    assert b["got_the_call"].earned_on == date(2026, 11, 20)
    assert b["offer"].earned_on == date(2026, 12, 1)
    assert b["first_post"].earned_on == date(2026, 11, 15)


def test_weeks_start_on_monday_in_the_given_time_zone(signed_in, session):
    uid = user_id(session)
    interview(session, uid, at("2026-12-07", 3), [6, 8, 6, 8, 6])  # Mon 3 am UTC: Sunday night in New York
    interview(session, uid, at("2026-12-08"), [9, 9, 9, 9, 9])
    interview(session, uid, at("2026-12-01"), [5, 5, 5, 5, 5])
    session.add(JourneyCheckIn(user_id=uid, day=date(2026, 12, 8)))
    application(session, uid, at("2026-12-09", 10))
    session.commit()

    utc = summarize(session, uid, UTC, NOW)
    assert utc.this_week.model_dump() == {"interviews": 2, "average_score": 7.9, "check_ins": 1, "applications": 1}
    assert utc.last_week.model_dump() == {"interviews": 1, "average_score": 5.0, "check_ins": 0, "applications": 0}

    new_york = summarize(session, uid, ZoneInfo("America/New_York"), NOW)
    assert (new_york.this_week.interviews, new_york.last_week.interviews) == (1, 2)


def test_endpoint_answers_with_all_badges(signed_in):
    res = signed_in.get("/api/journey/summary", params={"tz": "America/New_York"})
    assert res.status_code == 200
    body = res.json()
    assert [b["id"] for b in body["badges"]][:3] == ["first_steps", "ten_down", "gold_standard"]
    assert set(body) == {"badges", "this_week", "last_week"}


def test_endpoint_rejects_a_bad_zone_and_needs_sign_in(client, signed_in):
    assert signed_in.get("/api/journey/summary", params={"tz": "Mars/Olympus_Mons"}).status_code == 422
    signed_in.post("/api/auth/logout")
    assert signed_in.get("/api/journey/summary", params={"tz": "UTC"}).status_code == 401
