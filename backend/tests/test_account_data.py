"""Each account's own Profile and saved jobs."""

import pytest

from conftest import sign_in_as

PROFILE = {
    "name": "Jane Doe",
    "major": "BS Computer Science",
    "university": "The Ohio State University",
    "graduation_year": "2027",
    "experience_level": "Entry Level",
    "skills": ["Python", "SQL"],
    "experience_summary": "Built a course scheduler.",
    "target_role": "Software Engineer",
    "preferred_location": "Columbus, OH",
    "salary_range": "$70,000 - $90,000",
    "work_arrangement": "Remote",
    "priorities": ["Salary", "Career Growth"],
    "resume_text": "Jane Doe\nPython developer",
    "resume_file_name": "resume.pdf",
}


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/profile"),
        ("put", "/api/profile"),
        ("get", "/api/saved-jobs"),
        ("post", "/api/saved-jobs"),
        ("delete", "/api/saved-jobs?job_id=job_001"),
    ],
)
def test_signed_out_gets_401(client, method, path):
    kwargs = {"json": PROFILE} if method == "put" else {}
    res = getattr(client, method)(path, **kwargs)
    assert res.status_code == 401
    assert res.json()["detail"]["code"] == "not_signed_in"


# --- Profile ---


def test_a_new_account_has_no_profile(signed_in):
    res = signed_in.get("/api/profile")
    assert res.status_code == 200
    assert res.json() is None


def test_the_profile_is_saved_and_replaced(signed_in):
    assert signed_in.put("/api/profile", json=PROFILE).json() == PROFILE
    assert signed_in.get("/api/profile").json() == PROFILE

    changed = {**PROFILE, "skills": ["Go"], "priorities": []}
    signed_in.put("/api/profile", json=changed)
    assert signed_in.get("/api/profile").json() == changed


def test_missing_fields_get_defaults(signed_in):
    saved = signed_in.put("/api/profile", json={"name": "Jane"}).json()
    assert saved["name"] == "Jane"
    assert saved["skills"] == [] and saved["work_arrangement"] == "Hybrid"


@pytest.mark.parametrize(
    "change",
    [
        {"work_arrangement": "Sometimes"},
        {"priorities": ["Salary", "Location", "Job Stability", "Company Culture"]},
        {"priorities": ["Free snacks"]},
        {"resume_text": "x" * 15_001},
    ],
)
def test_bad_profiles_are_refused(signed_in, change):
    assert signed_in.put("/api/profile", json={**PROFILE, **change}).status_code == 422


def test_profiles_are_per_account(client):
    sign_in_as(client, "alice")
    client.put("/api/profile", json=PROFILE)

    sign_in_as(client, "bob")
    assert client.get("/api/profile").json() is None
    client.put("/api/profile", json={**PROFILE, "name": "Bob"})

    sign_in_as(client, "alice")
    assert client.get("/api/profile").json()["name"] == "Jane Doe"


# --- Saved jobs ---


def test_saving_and_removing_jobs(signed_in, sample_job):
    res = signed_in.post("/api/saved-jobs", json=sample_job)
    assert res.status_code == 201
    assert res.json()["job"]["id"] == "job_001"

    saved = signed_in.get("/api/saved-jobs").json()
    assert [s["job"]["title"] for s in saved] == ["Software Engineer Intern"]
    assert saved[0]["job"]["company_logo"] == ""  # stored whole, with defaults

    assert signed_in.delete("/api/saved-jobs", params={"job_id": "job_001"}).status_code == 204
    assert signed_in.get("/api/saved-jobs").json() == []
    # Removing one that isn't saved is fine.
    assert signed_in.delete("/api/saved-jobs", params={"job_id": "job_001"}).status_code == 204


def test_saving_twice_keeps_one(signed_in, sample_job):
    first = signed_in.post("/api/saved-jobs", json=sample_job).json()
    again = signed_in.post("/api/saved-jobs", json={**sample_job, "title": "Renamed"})
    assert again.status_code == 200
    assert again.json() == first
    assert len(signed_in.get("/api/saved-jobs").json()) == 1


def test_newest_saved_first(signed_in, sample_job):
    for i in range(3):
        signed_in.post("/api/saved-jobs", json={**sample_job, "id": f"job_{i}"})
    assert [s["job"]["id"] for s in signed_in.get("/api/saved-jobs").json()] == ["job_2", "job_1", "job_0"]


def test_job_ids_with_slashes_work(signed_in, sample_job):
    job = {**sample_job, "id": "abc/DEF+g=="}  # JSearch ids are base64
    signed_in.post("/api/saved-jobs", json=job)
    assert signed_in.delete("/api/saved-jobs", params={"job_id": "abc/DEF+g=="}).status_code == 204
    assert signed_in.get("/api/saved-jobs").json() == []


def test_saved_jobs_are_per_account(client, sample_job):
    sign_in_as(client, "alice")
    client.post("/api/saved-jobs", json=sample_job)

    sign_in_as(client, "bob")
    assert client.get("/api/saved-jobs").json() == []
    client.delete("/api/saved-jobs", params={"job_id": "job_001"})  # bob can't remove alice's

    sign_in_as(client, "alice")
    assert len(client.get("/api/saved-jobs").json()) == 1


def test_there_is_a_limit(signed_in, sample_job, monkeypatch):
    from app.routers import saved_jobs

    monkeypatch.setattr(saved_jobs, "MAX_SAVED_JOBS", 2)
    for i in range(2):
        signed_in.post("/api/saved-jobs", json={**sample_job, "id": f"job_{i}"})
    res = signed_in.post("/api/saved-jobs", json={**sample_job, "id": "job_9"})
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "too_many_saved"
