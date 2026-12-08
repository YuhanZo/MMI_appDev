"""Daily check-ins and the month view of the profile's check-in card."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.auth.models import User
from app.models import CodingSessionRecord, InterviewSessionRecord, JourneyCheckIn
from conftest import sign_in_as


def today():
    return datetime.now(timezone.utc).date()


def check_in(client, day):
    return client.post("/api/journey/checkins", json={"day": day.isoformat()})


def month_of(client, month, tz="UTC"):
    return client.get("/api/journey/days", params={"month": month, "tz": tz})


def test_checks_in_today_once(signed_in):
    first = check_in(signed_in, today())
    assert first.status_code == 201
    assert first.json() == {"day": today().isoformat(), "already_checked_in": False}

    again = check_in(signed_in, today())
    assert again.status_code == 200
    assert again.json()["already_checked_in"] is True


@pytest.mark.parametrize("offset", [-1, 1])
def test_accepts_the_neighbouring_dates_other_time_zones_may_be_on(signed_in, offset):
    assert check_in(signed_in, today() + timedelta(days=offset)).status_code == 201


@pytest.mark.parametrize("offset", [-2, 2, -30])
def test_refuses_any_other_day(signed_in, offset):
    res = check_in(signed_in, today() + timedelta(days=offset))
    assert res.status_code == 422
    assert res.json()["detail"] == "Only today can be checked in."


def test_month_lists_every_day_with_check_ins_and_counts(signed_in, session):
    user_id = session.scalar(select(User.id).where(User.username == "student"))
    for day in ("2026-11-02", "2026-11-03", "2026-11-30", "2026-10-31"):
        session.add(JourneyCheckIn(user_id=user_id, day=datetime.fromisoformat(day).date()))
    session.commit()

    res = month_of(signed_in, "2026-11")
    assert res.status_code == 200
    body = res.json()
    assert body["month"] == "2026-11"
    assert len(body["days"]) == 30
    assert body["days"][0] == {"day": "2026-11-01", "checked_in": False, "practice": 0}
    assert [d["day"] for d in body["days"] if d["checked_in"]] == ["2026-11-02", "2026-11-03", "2026-11-30"]
    assert (body["checked_in"], body["total_checked_in"]) == (3, 4)


def test_practice_counts_fall_on_the_day_in_the_given_time_zone(signed_in, session):
    user_id = session.scalar(select(User.id).where(User.username == "student"))
    late = datetime(2026, 12, 1, 3, 0, tzinfo=timezone.utc)  # Nov 30, 10 pm in New York
    session.add(InterviewSessionRecord(user_id=user_id, company="A", position="B", mode="behavioral", created_at=late))
    session.add(CodingSessionRecord(user_id=user_id, problem_id="budget-pair", language="python", created_at=late))
    session.commit()

    new_york = {d["day"]: d["practice"] for d in month_of(signed_in, "2026-11", "America/New_York").json()["days"]}
    assert new_york["2026-11-30"] == 2
    utc_nov = month_of(signed_in, "2026-11").json()["days"]
    assert sum(d["practice"] for d in utc_nov) == 0
    utc_dec = {d["day"]: d["practice"] for d in month_of(signed_in, "2026-12").json()["days"]}
    assert utc_dec["2026-12-01"] == 2


def test_each_account_sees_only_its_own_check_ins(signed_in):
    assert check_in(signed_in, today()).status_code == 201
    sign_in_as(signed_in, "other")
    body = month_of(signed_in, today().strftime("%Y-%m")).json()
    assert (body["checked_in"], body["total_checked_in"]) == (0, 0)
    assert check_in(signed_in, today()).status_code == 201  # its own first check-in


@pytest.mark.parametrize(
    "params",
    [
        {"month": "2026-13", "tz": "UTC"},
        {"month": "2026-1", "tz": "UTC"},
        {"month": "2026-11", "tz": "Mars/Olympus_Mons"},
        {"month": "2026-11"},
    ],
)
def test_month_rejects_a_bad_month_or_time_zone(signed_in, params):
    assert signed_in.get("/api/journey/days", params=params).status_code == 422


def test_signed_out_gets_401(client):
    assert check_in(client, today()).status_code == 401
    assert month_of(client, "2026-11").status_code == 401
