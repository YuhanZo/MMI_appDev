"""Job search with JOB_API_MODE=jsearch, against faked JSearch listings -- no real API calls."""

import asyncio
import json
import os
import time

import pytest

from app import job_api
from app.config import settings
from app.models import SearchLog

LISTING = {
    "job_id": "js_1",
    "job_title": "Software Engineer Intern",
    "employer_name": "Acme",
    "employer_logo": "https://logo.example/acme.png",
    "job_city": "Columbus",
    "job_state": "OH",
    "job_is_remote": False,
    "job_description": "Build services in Python.",
    "job_apply_link": "https://acme.example/apply",
}


def listing(job_id, title, **fields):
    return {**LISTING, "job_id": job_id, "job_title": title, **fields}


@pytest.fixture
def jsearch(monkeypatch):
    """Switch to JSearch mode; returns a function that sets the faked listings."""
    monkeypatch.setattr(settings, "job_api_mode", "jsearch")
    calls: list[dict] = []

    def serve(*listings, error: str | None = None, by_query: dict[str, list] | None = None):
        async def fake_fetch(params, api_key, ttl=job_api.CACHE_TTL_SECONDS):
            calls.append({**params, "_ttl": ttl} if ttl != job_api.CACHE_TTL_SECONDS else params)
            if error:
                raise job_api.JobApiError(error)
            if by_query is not None:
                return by_query[params["query"]]
            return list(listings)

        monkeypatch.setattr(job_api, "_fetch_listings", fake_fetch)
        return calls

    return serve


def search(client, **filters):
    body = {"job_functions": ["Software Engineer Intern"], "location": "Columbus, OH", **filters}
    return client.post("/api/jobs/search", json=body)


def test_listings_are_mapped_to_the_shared_job_format(client, jsearch):
    calls = jsearch(LISTING)
    res = search(client, work_models=["remote"], job_types=["internship"])

    assert res.status_code == 200
    assert res.json() == [
        {
            "id": "js_1",
            "title": "Software Engineer Intern",
            "company": "Acme",
            "location": "Columbus, OH",
            "description": "Build services in Python.",
            "url": "https://acme.example/apply",
            "company_logo": "https://logo.example/acme.png",
            "posted_at": "",
            "posted_at_utc": "",
            "employment_type": "",
            "work_model": "onsite",
            "salary": "",
            "benefits": [],
            "employer_website": "",
            "publisher": "",
        }
    ]
    assert calls[0]["query"] == "Software Engineer Intern in Columbus, OH"
    assert calls[0]["work_from_home"] == "true"
    assert calls[0]["employment_types"] == "INTERN"


def test_each_job_function_is_searched_and_duplicates_are_merged(client, jsearch):
    calls = jsearch(
        by_query={
            "Backend Engineer in Columbus, OH": [listing("a", "Backend Engineer"), listing("both", "Python Engineer")],
            "Python Engineer in Columbus, OH": [listing("both", "Python Engineer"), listing("b", "Python Developer")],
        }
    )
    res = search(client, job_functions=["Backend Engineer", "Python Engineer"])

    assert [c["query"] for c in calls] == ["Backend Engineer in Columbus, OH", "Python Engineer in Columbus, OH"]
    assert [j["id"] for j in res.json()] == ["a", "both", "b"]


def test_job_functions_must_be_one_to_five(client, jsearch):
    jsearch(LISTING)
    assert search(client, job_functions=[]).status_code == 422
    assert search(client, job_functions=["  "]).status_code == 422
    assert search(client, job_functions=[f"Role {i}" for i in range(6)]).status_code == 422


def test_job_types_and_experience_are_sent_together(client, jsearch):
    calls = jsearch(LISTING)
    search(client, job_types=["internship", "full_time"], experience_levels=["intern", "entry"])
    assert calls[0]["employment_types"] == "FULLTIME,INTERN"
    assert calls[0]["job_requirements"] == "no_experience,under_3_years_experience"
    assert "work_from_home" not in calls[0]


def test_senior_and_above_are_filtered_by_title(client, jsearch):
    jsearch(listing("s", "Sr. Backend Engineer"), listing("l", "Staff Engineer"), listing("j", "Backend Engineer"))
    assert [j["id"] for j in search(client, experience_levels=["senior"]).json()] == ["s"]
    assert [j["id"] for j in search(client, experience_levels=["senior", "lead"]).json()] == ["s", "l"]
    # A lower level in the mix keeps everything: JSearch's job_requirements covers it.
    assert len(search(client, experience_levels=["mid", "senior"]).json()) == 3


def test_work_models_match_any_chosen(client, jsearch):
    jsearch(
        listing("on", "Engineer"),
        listing("hy", "Engineer", job_description="Hybrid, 3 days in the office."),
        listing("re", "Engineer", job_is_remote=True),
    )
    assert [j["id"] for j in search(client, work_models=["onsite", "hybrid"]).json()] == ["on", "hy"]
    assert [j["id"] for j in search(client, work_models=["remote", "hybrid"]).json()] == ["hy", "re"]


def test_search_is_logged_with_the_remote_flag(client, session, jsearch):
    jsearch(LISTING)
    search(client, work_models=["remote"], job_functions=["Backend Engineer", "Data Engineer"])
    log = session.query(SearchLog).one()
    assert (log.role, log.remote, log.result_count) == ("Backend Engineer, Data Engineer", True, 1)


def test_jsearch_errors_are_a_502_with_a_message(client, jsearch):
    jsearch(error="JSearch returned 429: too many requests")
    res = search(client)
    assert res.status_code == 502
    assert res.json()["detail"] == {"message": "JSearch returned 429: too many requests", "code": "job_api_error"}


def test_jsearch_mode_requires_a_key():
    from pydantic import ValidationError

    from app.config import Settings

    with pytest.raises(ValidationError, match="JOB_API_MODE=jsearch needs"):
        Settings(_env_file=None, job_api_mode="jsearch", jsearch_api_key="")


def test_job_page_details_are_mapped_when_the_posting_has_them():
    job = job_api.to_job(
        listing(
            "d",
            "Data Analyst Intern",
            job_posted_at="1 day ago",
            job_employment_type="Internship",
            job_salary_string="28K–39K a year",
            job_benefits_strings=["Health insurance", "", "401(k)"],
            employer_website="https://acme.example",
            job_publisher="Indeed",
        )
    )
    assert job["posted_at"] == "1 day ago"
    assert job["employment_type"] == "Internship"
    assert job["salary"] == "28K–39K a year"
    assert job["benefits"] == ["Health insurance", "401(k)"]
    assert (job["employer_website"], job["publisher"]) == ("https://acme.example", "Indeed")


@pytest.mark.parametrize(
    ("fields", "salary"),
    [
        ({"job_min_salary": 30, "job_max_salary": 40, "job_salary_period": "HOUR"}, "$30–$40 an hour"),
        ({"job_min_salary": 90000, "job_max_salary": 116000, "job_salary_period": "YEAR"}, "$90K–$116K a year"),
        ({"job_min_salary": 75000}, "$75K"),
        ({}, ""),
    ],
)
def test_salary_is_built_from_min_and_max_when_there_is_no_text(fields, salary):
    assert job_api.salary_text(fields) == salary


@pytest.mark.parametrize(
    ("fields", "work_model"),
    [
        ({"job_is_remote": True}, "remote"),
        ({"job_is_remote": False, "job_description": "Hybrid: 3 days in the office."}, "hybrid"),
        ({"job_is_remote": False}, "onsite"),
        ({"job_is_remote": None}, ""),  # the posting doesn't say
    ],
)
def test_work_model_is_blank_when_the_posting_does_not_say(fields, work_model):
    assert job_api.to_job(listing("w", "Engineer", **fields))["work_model"] == work_model


def test_searches_differing_only_in_case_share_a_cache_entry():
    assert job_api._cache_path({"query": "SWE at nvidia"}) == job_api._cache_path({"query": "swe at NVIDIA "})
    assert job_api._cache_path({"query": "swe at nvidia"}) != job_api._cache_path({"query": "swe at intel"})
    with_filter = {"query": "swe at nvidia", "employment_types": "INTERN"}
    assert job_api._cache_path(with_filter) != job_api._cache_path({"query": "swe at nvidia"})


# Recommendations before a search (GET /api/jobs/feed)

# The real cached fetch, kept before conftest swaps it for one that refuses network calls.
REAL_FETCH = job_api._fetch_listings
FEED_QUERIES = {row["params"]["query"]: row for row in job_api.FEED_ROWS}


def test_feed_rows_are_shared_queries_cached_for_three_days(client, jsearch):
    calls = jsearch(listing("f1", "Software Engineer"))
    res = client.get("/api/jobs/feed")
    assert res.status_code == 200
    rows = res.json()["rows"]
    assert [r["key"] for r in rows] == ["latest", "remote"]
    assert rows[1] == {
        "key": "remote",
        "title": "Remote picks",
        "subtitle": "Software Engineer · United States",
        # JSearch often says job_is_remote: false even for a remote-only query.
        "jobs": [{**job_api.to_job(listing("f1", "Software Engineer")), "work_model": "remote"}],
    }
    assert rows[0]["jobs"][0]["work_model"] == "onsite"
    # Nothing from the user goes into the queries, so everyone shares the cache.
    assert [c["query"] for c in calls] == list(FEED_QUERIES)
    assert {c["_ttl"] for c in calls} == {job_api.FEED_CACHE_TTL_SECONDS}
    assert calls[1]["work_from_home"] == "true"


def test_feed_latest_row_is_newest_first(client, jsearch):
    jsearch(
        listing("old", "Old", job_posted_at_datetime_utc="2026-11-01T00:00:00.000Z"),
        listing("undated", "Undated"),
        listing("new", "New", job_posted_at_datetime_utc="2026-12-08T00:00:00.000Z"),
    )
    latest = client.get("/api/jobs/feed").json()["rows"][0]
    assert [j["id"] for j in latest["jobs"]] == ["new", "old", "undated"]
    assert latest["jobs"][0]["posted_at_utc"] == "2026-12-08T00:00:00.000Z"


def test_feed_drops_a_failing_row_and_502s_when_all_fail(client, monkeypatch, jsearch):
    jsearch()

    async def remote_fails(params, api_key, ttl=0):
        if params.get("work_from_home"):
            raise job_api.JobApiError("quota used up")
        return [listing("f1", "Software Engineer Intern")]

    monkeypatch.setattr(job_api, "_fetch_listings", remote_fails)
    assert [r["key"] for r in client.get("/api/jobs/feed").json()["rows"]] == ["latest"]

    jsearch(error="quota used up")
    res = client.get("/api/jobs/feed")
    assert res.status_code == 502
    assert res.json()["detail"] == {"message": "quota used up", "code": "job_api_error"}


def test_feed_is_not_logged_as_a_search(client, session, jsearch):
    jsearch(listing("f1", "Software Engineer"))
    client.get("/api/jobs/feed")
    assert session.query(SearchLog).count() == 0


def test_feed_reuses_a_two_day_old_cache_that_a_search_would_refresh(tmp_path, monkeypatch):
    monkeypatch.setattr(job_api, "CACHE_DIR", tmp_path)
    params = {"query": "Software Engineer in United States"}
    cached = job_api._cache_path(params)
    cached.write_text(json.dumps([listing("c1", "Cached")]), encoding="utf-8")
    two_days_ago = time.time() - 2 * 24 * 60 * 60
    os.utime(cached, (two_days_ago, two_days_ago))

    class Offline:
        def __init__(self, **_):
            raise AssertionError("should have used the cache")

    monkeypatch.setattr(job_api.httpx, "AsyncClient", Offline)
    got = asyncio.run(REAL_FETCH(params, "key", ttl=job_api.FEED_CACHE_TTL_SECONDS))
    assert [r["job_id"] for r in got] == ["c1"]
    with pytest.raises(AssertionError):
        asyncio.run(REAL_FETCH(params, "key"))
