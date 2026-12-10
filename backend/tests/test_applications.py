"""Job applications tracked by hand on the Applications page."""

import pytest

from app.routers import applications as applications_router
from conftest import sign_in_as

ONE = {"company": "Aivana", "role": "Backend Engineer Intern"}


def add(client, **fields):
    return client.post("/api/applications", json={**ONE, **fields})


def test_adds_one_with_defaults_and_lists_it(signed_in):
    res = add(signed_in)
    assert res.status_code == 201
    body = res.json()
    assert {k: body[k] for k in ("company", "role", "status", "applied_on", "link", "notes")} == {
        **ONE, "status": "wishlist", "applied_on": None, "link": "", "notes": ""
    }
    assert body["created_at"].endswith(("Z", "+00:00"))
    assert signed_in.get("/api/applications").json() == [body]


def test_lists_the_newest_first(signed_in):
    add(signed_in, company="First")
    add(signed_in, company="Second")
    assert [a["company"] for a in signed_in.get("/api/applications").json()] == ["Second", "First"]


def test_trims_and_keeps_every_field(signed_in):
    res = add(
        signed_in,
        company="  Nvidia ",
        status="interview",
        applied_on="2026-12-01",
        link="https://example.com/jobs/1",
        notes="Recruiter call on Friday.",
    )
    body = res.json()
    assert (body["company"], body["status"], body["applied_on"], body["link"], body["notes"]) == (
        "Nvidia", "interview", "2026-12-01", "https://example.com/jobs/1", "Recruiter call on Friday."
    )


@pytest.mark.parametrize(
    "fields",
    [
        {"company": "  "},
        {"role": ""},
        {"status": "ghosted"},
        {"applied_on": "last week"},
        {"link": "javascript:alert(1)"},
        {"link": "example.com"},
        {"notes": "x" * 2001},
        {"salary": "100k"},
    ],
)
def test_rejects_bad_fields(signed_in, fields):
    assert add(signed_in, **fields).status_code == 422


def test_updates_only_the_fields_sent(signed_in):
    created = add(signed_in, applied_on="2026-12-01", notes="Referral").json()
    res = signed_in.patch(f"/api/applications/{created['id']}", json={"status": "oa"})
    assert res.status_code == 200
    body = res.json()
    assert (body["status"], body["applied_on"], body["notes"]) == ("oa", "2026-12-01", "Referral")

    cleared = signed_in.patch(f"/api/applications/{created['id']}", json={"applied_on": None}).json()
    assert cleared["applied_on"] is None


@pytest.mark.parametrize("fields", [{"company": None}, {"status": None}, {"status": "ghosted"}, {"link": "ftp://x"}])
def test_update_rejects_bad_fields(signed_in, fields):
    created = add(signed_in).json()
    assert signed_in.patch(f"/api/applications/{created['id']}", json=fields).status_code == 422


def test_deletes_one(signed_in):
    created = add(signed_in).json()
    assert signed_in.delete(f"/api/applications/{created['id']}").status_code == 204
    assert signed_in.get("/api/applications").json() == []
    assert signed_in.delete(f"/api/applications/{created['id']}").status_code == 404


def test_each_account_sees_and_changes_only_its_own(signed_in):
    created = add(signed_in).json()
    sign_in_as(signed_in, "other")
    assert signed_in.get("/api/applications").json() == []
    assert signed_in.patch(f"/api/applications/{created['id']}", json={"status": "offer"}).status_code == 404
    assert signed_in.delete(f"/api/applications/{created['id']}").status_code == 404


def test_refuses_past_the_limit(signed_in, monkeypatch):
    monkeypatch.setattr(applications_router, "MAX_APPLICATIONS", 2)
    add(signed_in)
    add(signed_in)
    res = add(signed_in)
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "too_many_applications"


def test_signed_out_gets_401(client):
    assert client.get("/api/applications").status_code == 401
    assert client.post("/api/applications", json=ONE).status_code == 401
    assert client.patch("/api/applications/1", json={"status": "oa"}).status_code == 401
    assert client.delete("/api/applications/1").status_code == 401
    assert client.put("/api/applications/order", json={"ids": []}).status_code == 401


def test_pins_and_unpins_without_counting_as_an_update(signed_in):
    created = add(signed_in).json()
    assert created["pinned_at"] is None
    url = f"/api/applications/{created['id']}"

    pinned = signed_in.patch(url, json={"pinned": True}).json()
    assert pinned["pinned_at"] is not None
    assert pinned["updated_at"] == created["updated_at"]
    again = signed_in.patch(url, json={"pinned": True}).json()
    assert again["pinned_at"] == pinned["pinned_at"]  # pinning again keeps its place
    assert signed_in.get("/api/applications").json()[0]["pinned_at"] == pinned["pinned_at"]

    unpinned = signed_in.patch(url, json={"pinned": False}).json()
    assert unpinned["pinned_at"] is None
    assert unpinned["updated_at"] == created["updated_at"]


def test_pinned_cannot_be_null(signed_in):
    created = add(signed_in).json()
    assert signed_in.patch(f"/api/applications/{created['id']}", json={"pinned": None}).status_code == 422


def test_another_account_cannot_pin_it(signed_in):
    created = add(signed_in).json()
    sign_in_as(signed_in, "other")
    assert signed_in.patch(f"/api/applications/{created['id']}", json={"pinned": True}).status_code == 404


def test_pinned_at_is_added_to_an_existing_applications_table():
    from sqlalchemy import create_engine, inspect, text

    from app.migrations import add_missing_columns

    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE applications (id INTEGER PRIMARY KEY, company VARCHAR(200))"))
        conn.execute(text("INSERT INTO applications (company) VALUES ('Old')"))
    add_missing_columns(engine)
    assert {"pinned_at", "position"} <= {c["name"] for c in inspect(engine).get_columns("applications")}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT pinned_at, position FROM applications")).one() == (None, None)


def order(client, ids):
    return client.put("/api/applications/order", json={"ids": ids})


def test_keeps_the_order_the_student_drags_without_counting_as_an_update(signed_in):
    a, b, c = (add(signed_in, company=name).json() for name in "ABC")
    assert a["position"] is None  # until the list is first arranged
    res = order(signed_in, [b["id"], c["id"], a["id"]])
    assert res.status_code == 200
    assert [(x["company"], x["position"]) for x in res.json()] == [("B", 0), ("C", 1), ("A", 2)]
    assert res.json()[2]["updated_at"] == a["updated_at"]
    positions = {x["company"]: x["position"] for x in signed_in.get("/api/applications").json()}
    assert positions == {"A": 2, "B": 0, "C": 1}


def test_once_arranged_a_new_or_newly_pinned_one_goes_to_the_top(signed_in):
    a, b = (add(signed_in, company=name).json() for name in "AB")
    order(signed_in, [a["id"], b["id"]])
    assert add(signed_in, company="New").json()["position"] == -1
    pinned = signed_in.patch(f"/api/applications/{b['id']}", json={"pinned": True}).json()
    assert pinned["position"] == -2
    # Unpinned, it keeps that place: the top of the unpinned ones.
    assert signed_in.patch(f"/api/applications/{b['id']}", json={"pinned": False}).json()["position"] == -2


@pytest.mark.parametrize("ids", ["missing", "repeated", "foreign"])
def test_order_must_list_each_of_your_applications_once(signed_in, ids):
    a, b = (add(signed_in, company=name).json() for name in "AB")
    sign_in_as(signed_in, "other")
    theirs = add(signed_in, company="Theirs").json()
    sign_in_as(signed_in, "student")
    sent = {"missing": [a["id"]], "repeated": [a["id"], a["id"], b["id"]], "foreign": [a["id"], b["id"], theirs["id"]]}[ids]
    res = order(signed_in, sent)
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "bad_order"
    assert all(x["position"] is None for x in signed_in.get("/api/applications").json())
