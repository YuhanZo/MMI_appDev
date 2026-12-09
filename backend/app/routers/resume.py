"""The Resume Studio: the resume in use, its earlier versions, and the PDFs they came from."""

import asyncio
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from sqlalchemy.orm import Session

from app import resume, resume_versions as rv
from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import ResumeVersionRecord
from app.schemas import (
    MAX_RESUME_CHARS,
    ResumeVersion,
    ResumeVersionInfo,
    ResumeVersionInput,
    ResumeVersions,
    UploadedResumeVersion,
)

router = APIRouter(prefix="/api/resume", tags=["resume"])


def _utc(at: datetime) -> datetime:
    # SQLite gives naive datetimes back; they're stored in UTC.
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _info(db: Session, v: ResumeVersionRecord) -> dict:
    return {
        "id": v.id,
        "source": v.source,
        "note": v.note,
        "file_name": v.file_name,
        "chars": len(v.text),
        "created_at": _utc(v.created_at),
        "pdf_version_id": v.pdf_version_id if rv.has_pdf(db, v) else None,
    }


def _own(version_id: int, user: User, db: Session) -> ResumeVersionRecord:
    version = db.get(ResumeVersionRecord, version_id)
    if version is None or version.user_id != user.id:  # another account's looks the same as none
        raise HTTPException(status_code=404, detail="Version not found")
    return version


async def read_upload(file: UploadFile) -> tuple[bytes, str]:
    """The uploaded file's bytes and its text, or the error to show (413 too big, 422 unreadable)."""
    data = await file.read(resume.MAX_UPLOAD_BYTES + 1)
    if len(data) > resume.MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail={"message": "That file is over 5 MB. Upload a smaller resume.", "code": "file_too_large"},
        )
    try:
        text = await asyncio.to_thread(resume.extract_text, file.filename or "", data)
    except resume.ResumeError as e:
        raise HTTPException(status_code=422, detail={"message": str(e), "code": "bad_resume"}) from e
    return data, text


@router.get("/versions", response_model=ResumeVersions)
def list_versions(user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeVersions:
    """The account's resume versions, newest first, without their text."""
    rv.ensure_first_version(db, user.id)
    newest = rv.versions(db, user.id)
    current = rv.current_version(db, user.id, newest)
    return ResumeVersions(
        current_id=current.id if current else None,
        versions=[ResumeVersionInfo(**_info(db, v)) for v in newest],
    )


@router.get("/versions/{version_id}", response_model=ResumeVersion)
def get_version(version_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeVersion:
    version = _own(version_id, user, db)
    return ResumeVersion(**_info(db, version), text=version.text)


@router.get("/versions/{version_id}/pdf")
def get_pdf(version_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """The PDF an upload version was made from, to show in the browser's own viewer. Sent so
    it can't run anything on our pages: sandboxed, never sniffed as another type."""
    version = _own(version_id, user, db)
    if version.pdf is None:
        raise HTTPException(status_code=404, detail="No PDF for this version")
    name = (version.file_name or "resume.pdf").replace('"', "")
    return Response(
        content=version.pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{name}"',
            "Content-Security-Policy": "sandbox",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/upload", response_model=UploadedResumeVersion, status_code=201)
async def upload_version(
    file: UploadFile, note: str = Form(default="", max_length=120), user: User = Depends(current_user), db: Session = Depends(get_db)
) -> UploadedResumeVersion:
    """Uploads a resume (PDF, Word or text): its text becomes the resume in use, as a new
    version. A real PDF (one that starts with %PDF-) is kept to be shown as it looks."""
    data, text = await read_upload(file)
    if not text.strip():
        raise HTTPException(status_code=422, detail={"message": "No text could be read from that file.", "code": "bad_resume"})
    kept = text[:MAX_RESUME_CHARS]
    file_name = (file.filename or "resume")[:255]
    rv.ensure_first_version(db, user.id)
    rv.set_current_resume(db, user.id, kept, file_name)
    pdf = data if data.startswith(b"%PDF-") else None
    version = rv.record_version(db, user.id, kept, file_name, "upload", note.strip(), pdf=pdf)
    db.commit()
    return UploadedResumeVersion(**_info(db, version), text=version.text, truncated=len(text) > MAX_RESUME_CHARS)


@router.post("/versions", response_model=ResumeVersion, status_code=201)
def save_version(body: ResumeVersionInput, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeVersion:
    """Saves edited text as the resume in use, and as a new version. It keeps showing the PDF
    the text came from, though the text may now differ from it."""
    rv.ensure_first_version(db, user.id)
    text, file_name = rv.current_resume(db, user.id)
    if body.text == text:
        raise HTTPException(status_code=422, detail={"message": "Nothing has changed since the last version.", "code": "unchanged"})
    current = rv.current_version(db, user.id, rv.versions(db, user.id))
    rv.set_current_resume(db, user.id, body.text, file_name)
    version = rv.record_version(
        db, user.id, body.text, file_name, "edit", body.note.strip(), pdf_version_id=current.pdf_version_id if current else None
    )
    db.commit()
    return ResumeVersion(**_info(db, version), text=version.text)


@router.post("/versions/{version_id}/restore", response_model=ResumeVersion, status_code=201)
def restore_version(version_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeVersion:
    """Makes an earlier version the resume in use again, as a new version (so it can be undone)."""
    old = _own(version_id, user, db)
    rv.set_current_resume(db, user.id, old.text, old.file_name)
    version = rv.record_version(db, user.id, old.text, old.file_name, "restore", old.note, pdf_version_id=old.pdf_version_id)
    db.commit()
    return ResumeVersion(**_info(db, version), text=version.text)
