"""Resume versions (the Resume Studio): every change to the resume in use is kept."""

from app import resume_versions
from app.models import ProfileRecord, ResumeCurrentRecord
from conftest import sign_in_as
from test_resume import make_docx, make_pdf


def save_profile(client, text, file_name="resume.pdf"):
    res = client.put("/api/profile", json={"resume_text": text, "resume_file_name": file_name})
    assert res.status_code == 200


def listed(client):
    res = client.get("/api/resume/versions")
    assert res.status_code == 200
    return res.json()


def current_text(client):
    return client.get("/api/profile").json()["resume_text"]


def test_no_resume_means_no_versions(signed_in):
    assert listed(signed_in) == {"current_id": None, "versions": []}


def test_each_new_resume_on_the_profile_is_kept(signed_in):
    save_profile(signed_in, "First resume")
    save_profile(signed_in, "First resume")  # unchanged: no new version
    save_profile(signed_in, "Second resume", "v2.pdf")
    body = listed(signed_in)
    assert [(v["source"], v["file_name"], v["chars"]) for v in body["versions"]] == [
        ("upload", "v2.pdf", len("Second resume")),
        ("upload", "resume.pdf", len("First resume")),
    ]
    assert body["current_id"] == body["versions"][0]["id"]
    assert "text" not in body["versions"][0]


def test_a_resume_from_before_versions_becomes_the_first(signed_in, session):
    from sqlalchemy import select

    from app.auth.models import User

    uid = session.scalar(select(User.id).where(User.username == "student"))
    session.add(ProfileRecord(user_id=uid, data={"resume_text": "Old resume", "resume_file_name": "old.docx"}))
    session.commit()
    body = listed(signed_in)
    assert [(v["source"], v["file_name"]) for v in body["versions"]] == [("upload", "old.docx")]
    assert body["current_id"] == body["versions"][0]["id"]


def test_saving_an_edit_makes_it_the_resume_in_use(signed_in):
    save_profile(signed_in, "Draft")
    res = signed_in.post("/api/resume/versions", json={"text": "Draft, tailored", "note": "  For Stripe "})
    assert res.status_code == 201
    saved = res.json()
    assert (saved["source"], saved["note"], saved["text"], saved["file_name"]) == ("edit", "For Stripe", "Draft, tailored", "resume.pdf")
    assert current_text(signed_in) == "Draft, tailored"
    assert listed(signed_in)["current_id"] == saved["id"]


def test_an_edit_needs_a_change_and_some_text(signed_in):
    save_profile(signed_in, "Same")
    res = signed_in.post("/api/resume/versions", json={"text": "Same"})
    assert res.status_code == 422
    assert res.json()["detail"]["code"] == "unchanged"
    assert signed_in.post("/api/resume/versions", json={"text": ""}).status_code == 422
    assert signed_in.post("/api/resume/versions", json={"text": "x" * 15_001}).status_code == 422
    assert signed_in.post("/api/resume/versions", json={"text": "ok", "note": "n" * 121}).status_code == 422


def test_editing_without_a_profile_creates_one(signed_in):
    assert signed_in.post("/api/resume/versions", json={"text": "Typed from scratch"}).status_code == 201
    assert current_text(signed_in) == "Typed from scratch"


def test_reads_one_version_with_its_text(signed_in):
    save_profile(signed_in, "Full text here")
    version_id = listed(signed_in)["versions"][0]["id"]
    res = signed_in.get(f"/api/resume/versions/{version_id}")
    assert res.status_code == 200
    assert res.json()["text"] == "Full text here"


def test_using_an_earlier_version_moves_in_use_without_copying_it(signed_in):
    save_profile(signed_in, "Version one")
    first = listed(signed_in)["versions"][0]["id"]
    signed_in.post("/api/resume/versions", json={"text": "Version two", "note": "rewrite"})

    res = signed_in.post(f"/api/resume/versions/{first}/restore")
    assert res.status_code == 200
    assert (res.json()["id"], res.json()["source"], res.json()["text"]) == (first, "upload", "Version one")
    assert current_text(signed_in) == "Version one"
    body = listed(signed_in)
    assert [v["source"] for v in body["versions"]] == ["edit", "upload"]  # nothing new
    assert body["current_id"] == first


def test_the_version_used_wins_over_a_newer_one_with_the_same_text(signed_in):
    save_profile(signed_in, "Same text")
    older = listed(signed_in)["versions"][0]["id"]
    signed_in.post("/api/resume/versions", json={"text": "Other text"})
    signed_in.post("/api/resume/versions", json={"text": "Same text", "note": "again"})
    newer = listed(signed_in)["versions"][0]["id"]
    assert listed(signed_in)["current_id"] == newer

    signed_in.post(f"/api/resume/versions/{older}/restore")
    assert listed(signed_in)["current_id"] == older


def test_a_new_version_after_using_an_old_one_becomes_the_one_in_use(signed_in):
    save_profile(signed_in, "One")
    first = listed(signed_in)["versions"][0]["id"]
    signed_in.post("/api/resume/versions", json={"text": "Two"})
    signed_in.post(f"/api/resume/versions/{first}/restore")

    latest = signed_in.post("/api/resume/versions", json={"text": "Three"}).json()
    assert listed(signed_in)["current_id"] == latest["id"]
    assert current_text(signed_in) == "Three"


def test_accounts_without_a_marked_version_still_find_the_one_in_use(signed_in, session):
    save_profile(signed_in, "Older account")
    session.query(ResumeCurrentRecord).delete()  # as before versions were marked
    session.commit()
    body = listed(signed_in)
    assert body["current_id"] == body["versions"][0]["id"]


def test_keeps_only_the_newest_versions(signed_in, monkeypatch):
    monkeypatch.setattr(resume_versions, "MAX_VERSIONS", 3)
    save_profile(signed_in, "v0")
    for i in range(1, 5):
        signed_in.post("/api/resume/versions", json={"text": f"v{i}"})
    texts = [signed_in.get(f"/api/resume/versions/{v['id']}").json()["text"] for v in listed(signed_in)["versions"]]
    assert texts == ["v4", "v3", "v2"]


def test_each_account_sees_only_its_own(signed_in):
    save_profile(signed_in, "Mine")
    version_id = listed(signed_in)["versions"][0]["id"]
    sign_in_as(signed_in, "other")
    assert listed(signed_in)["versions"] == []
    assert signed_in.get(f"/api/resume/versions/{version_id}").status_code == 404
    assert signed_in.post(f"/api/resume/versions/{version_id}/restore").status_code == 404


def test_signed_out_gets_401(client):
    assert client.get("/api/resume/versions").status_code == 401
    assert client.get("/api/resume/versions/1").status_code == 401
    assert client.post("/api/resume/versions", json={"text": "x"}).status_code == 401
    assert client.post("/api/resume/versions/1/restore").status_code == 401


def upload(client, name, data, note=""):
    return client.post("/api/resume/upload", files={"file": (name, data)}, data={"note": note})


def test_uploading_a_pdf_keeps_it_and_shows_it(signed_in):
    pdf = make_pdf("Alex Doe Software Engineer")
    res = upload(signed_in, "alex.pdf", pdf, note="Fall 2026")
    assert res.status_code == 201
    body = res.json()
    assert (body["source"], body["file_name"], body["note"], body["truncated"]) == ("upload", "alex.pdf", "Fall 2026", False)
    assert "Alex Doe" in body["text"]
    assert body["pdf_version_id"] == body["id"]
    assert "Alex Doe" in current_text(signed_in)

    shown = signed_in.get(f"/api/resume/versions/{body['id']}/pdf")
    assert shown.status_code == 200
    assert shown.content == pdf
    assert shown.headers["content-type"] == "application/pdf"
    assert shown.headers["content-security-policy"] == "sandbox"
    assert shown.headers["x-content-type-options"] == "nosniff"


def test_a_word_upload_keeps_only_its_text(signed_in):
    body = upload(signed_in, "cv.docx", make_docx("Jordan Lee", ["Python"])).json()
    assert "Jordan Lee" in body["text"]
    assert body["pdf_version_id"] is None
    assert signed_in.get(f"/api/resume/versions/{body['id']}/pdf").status_code == 404


def test_something_calling_itself_pdf_is_not_kept_as_one(signed_in):
    res = upload(signed_in, "fake.pdf", b"not a pdf at all")
    assert res.status_code == 422  # unreadable, so not uploaded at all


def test_edits_show_the_pdf_they_came_from_and_using_it_again_shows_its_own(signed_in):
    first = upload(signed_in, "a.pdf", make_pdf("Version A text")).json()
    edited = signed_in.post("/api/resume/versions", json={"text": "Version A text, edited"}).json()
    assert edited["pdf_version_id"] == first["id"]
    assert signed_in.get(f"/api/resume/versions/{edited['id']}/pdf").status_code == 404  # the PDF lives with `first`
    used = signed_in.post(f"/api/resume/versions/{first['id']}/restore").json()
    assert (used["id"], used["file_name"], used["pdf_version_id"]) == (first["id"], "a.pdf", first["id"])


def test_only_the_newest_pdfs_are_kept(signed_in, monkeypatch):
    monkeypatch.setattr(resume_versions, "MAX_PDFS", 2)
    ids = [upload(signed_in, f"r{i}.pdf", make_pdf(f"Resume number {i}")).json()["id"] for i in range(3)]
    assert signed_in.get(f"/api/resume/versions/{ids[0]}/pdf").status_code == 404
    assert signed_in.get(f"/api/resume/versions/{ids[2]}/pdf").status_code == 200
    oldest = next(v for v in listed(signed_in)["versions"] if v["id"] == ids[0])
    assert oldest["pdf_version_id"] is None  # its text stays


def test_uploads_are_checked_like_the_profile_s(signed_in):
    res = upload(signed_in, "big.pdf", b"%PDF-" + b"x" * (5 * 1024 * 1024 + 1))
    assert res.status_code == 413
    assert upload(signed_in, "a.pdf", make_pdf("ok"), note="n" * 121).status_code == 422


def test_another_account_s_pdf_is_404(signed_in):
    first = upload(signed_in, "a.pdf", make_pdf("Private resume")).json()
    sign_in_as(signed_in, "other")
    assert signed_in.get(f"/api/resume/versions/{first['id']}/pdf").status_code == 404
    signed_in.cookies.clear()
    assert signed_in.get(f"/api/resume/versions/{first['id']}/pdf").status_code == 401
    assert signed_in.post("/api/resume/upload", files={"file": ("a.pdf", b"%PDF-")}).status_code == 401


def test_deletes_a_version_that_is_not_in_use(signed_in):
    save_profile(signed_in, "Old one")
    old = listed(signed_in)["versions"][0]["id"]
    signed_in.post("/api/resume/versions", json={"text": "New one"})

    assert signed_in.delete(f"/api/resume/versions/{old}").status_code == 204
    body = listed(signed_in)
    assert [v["id"] for v in body["versions"]] == [body["current_id"]]
    assert signed_in.get(f"/api/resume/versions/{old}").status_code == 404
    assert current_text(signed_in) == "New one"


def test_the_version_in_use_cannot_be_deleted(signed_in):
    save_profile(signed_in, "In use")
    in_use = listed(signed_in)["versions"][0]["id"]
    res = signed_in.delete(f"/api/resume/versions/{in_use}")
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "in_use"
    assert listed(signed_in)["current_id"] == in_use


def test_deleting_a_pdf_others_borrowed_leaves_them_without_one(signed_in):
    first = upload(signed_in, "a.pdf", make_pdf("Version A text")).json()
    edited = signed_in.post("/api/resume/versions", json={"text": "Version A text, edited"}).json()
    assert edited["pdf_version_id"] == first["id"]

    assert signed_in.delete(f"/api/resume/versions/{first['id']}").status_code == 204
    shown = next(v for v in listed(signed_in)["versions"] if v["id"] == edited["id"])
    assert shown["pdf_version_id"] is None
    assert signed_in.get(f"/api/resume/versions/{edited['id']}/pdf").status_code == 404


def test_only_the_owner_can_delete(signed_in):
    save_profile(signed_in, "Mine")
    signed_in.post("/api/resume/versions", json={"text": "Mine, newer"})
    old = listed(signed_in)["versions"][-1]["id"]
    sign_in_as(signed_in, "other")
    assert signed_in.delete(f"/api/resume/versions/{old}").status_code == 404
    signed_in.post("/api/auth/logout")
    assert signed_in.delete(f"/api/resume/versions/{old}").status_code == 401


TYPST = '#let name = "Alex Doe"\n= #name\n'


def test_a_version_from_the_editor_keeps_its_typst_source(signed_in):
    res = signed_in.post(
        "/api/resume/upload",
        files={"file": ("resume.pdf", make_pdf("Alex Doe from the editor"), "application/pdf")},
        data={"note": "For Google", "typst_source": TYPST},
    )
    assert res.status_code == 201
    made = res.json()
    assert (made["editable"], made["typst_source"]) == (True, TYPST)
    assert listed(signed_in)["versions"][0]["editable"] is True
    assert signed_in.get(f"/api/resume/versions/{made['id']}").json()["typst_source"] == TYPST


def test_an_uploaded_pdf_has_no_source_and_isnt_editable(signed_in):
    made = upload(signed_in, "a.pdf", make_pdf("Uploaded resume text")).json()
    assert (made["editable"], made["typst_source"]) == (False, None)
    assert signed_in.get(f"/api/resume/versions/{made['id']}").json()["typst_source"] is None


def test_the_source_is_at_most_100_000_characters(signed_in):
    res = signed_in.post(
        "/api/resume/upload",
        files={"file": ("resume.pdf", make_pdf("Too long a source"), "application/pdf")},
        data={"typst_source": "x" * 100_001},
    )
    assert res.status_code == 422


def test_typst_source_is_added_to_an_existing_versions_table():
    from sqlalchemy import create_engine, inspect, text

    from app.migrations import add_missing_columns

    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE resume_versions (id INTEGER PRIMARY KEY, text TEXT)"))
        conn.execute(text("INSERT INTO resume_versions (text) VALUES ('old')"))
    add_missing_columns(engine)
    assert "typst_source" in {c["name"] for c in inspect(engine).get_columns("resume_versions")}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT typst_source FROM resume_versions")).scalar() is None
