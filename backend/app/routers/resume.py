"""The Resume Studio: the resume in use, its earlier versions, the PDFs they came from, and a
conversation with Aivana about the resume."""

import asyncio
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app import resume, resume_ai, resume_edit, resume_versions as rv
from app.aivana import AivanaError
from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import ResumeChatMessageRecord, ResumeChatState, ResumeEditUseRecord, ResumeSourceRecord, ResumeVersionRecord
from app.schemas import (
    MAX_RESUME_CHARS,
    MAX_RESUME_SOURCE_CHARS,
    ResumeChat,
    ResumeChatMessage,
    ResumeChatTurn,
    ResumeEditChange,
    ResumeEditRequest,
    ResumeEditResult,
    ResumeSource,
    ResumeSourceInput,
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
        "editable": v.typst_source is not None,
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
    return ResumeVersion(**_info(db, version), text=version.text, typst_source=version.typst_source)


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
    file: UploadFile,
    note: str = Form(default="", max_length=120),
    typst_source: str | None = Form(default=None, max_length=MAX_RESUME_SOURCE_CHARS),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> UploadedResumeVersion:
    """Uploads a resume (PDF, Word or text): its text becomes the resume in use, as a new
    version. A real PDF (one that starts with %PDF-) is kept to be shown as it looks. The
    editor sends its Typst source too, so the version can be edited again later."""
    data, text = await read_upload(file)
    if not text.strip():
        raise HTTPException(status_code=422, detail={"message": "No text could be read from that file.", "code": "bad_resume"})
    kept = text[:MAX_RESUME_CHARS]
    file_name = (file.filename or "resume")[:255]
    rv.ensure_first_version(db, user.id)
    rv.set_current_resume(db, user.id, kept, file_name)
    pdf = data if data.startswith(b"%PDF-") else None
    version = rv.record_version(db, user.id, kept, file_name, "upload", note.strip(), pdf=pdf, typst_source=typst_source)
    db.commit()
    return UploadedResumeVersion(
        **_info(db, version), text=version.text, typst_source=version.typst_source, truncated=len(text) > MAX_RESUME_CHARS
    )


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
    return ResumeVersion(**_info(db, version), text=version.text, typst_source=version.typst_source)


@router.post("/versions/{version_id}/restore", response_model=ResumeVersion)
def restore_version(version_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeVersion:
    """Makes an earlier version the resume in use again. Nothing is copied: the version keeps
    its name and note, and any other version can be used again the same way."""
    version = _own(version_id, user, db)
    rv.set_current_resume(db, user.id, version.text, version.file_name)
    rv.set_current_version(db, user.id, version.id)
    db.commit()
    return ResumeVersion(**_info(db, version), text=version.text, typst_source=version.typst_source)


@router.delete("/versions/{version_id}", status_code=204)
def delete_version(version_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """Deletes a version for good, with its PDF. The one in use can't be deleted (409
    `in_use`): switch to another first, so there is always a resume in use."""
    version = _own(version_id, user, db)
    current = rv.current_version(db, user.id, rv.versions(db, user.id))
    if current is not None and current.id == version.id:
        raise HTTPException(
            status_code=409,
            detail={"message": "This is the version in use. Use another one first.", "code": "in_use"},
        )
    db.delete(version)
    db.commit()
    return Response(status_code=204)


# The AI Mentor tab: one conversation per account, a few messages a day (each is an Aivana call).
DAILY_CHAT_LIMIT = 20
BUSY_FOR = timedelta(seconds=90)  # longer than Aivana takes, so a lost request frees itself


@router.get("/source", response_model=ResumeSource)
def get_source(user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeSource:
    """The editor's Typst draft; empty before the editor is first used."""
    record = db.get(ResumeSourceRecord, user.id)
    if record is None:
        return ResumeSource(source="", updated_at=None)
    return ResumeSource(source=record.source, updated_at=_utc(record.updated_at))


@router.put("/source", response_model=ResumeSource)
def save_source(body: ResumeSourceInput, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeSource:
    """Keeps the editor's draft (the editor saves as you type). Only text is stored: the
    browser compiles it, so the server never runs it."""
    record = db.get(ResumeSourceRecord, user.id)
    if record is None:
        record = ResumeSourceRecord(user_id=user.id, source=body.source)
        db.add(record)
    else:
        record.source = body.source
    db.commit()
    return ResumeSource(source=record.source, updated_at=_utc(record.updated_at))


def _chat(db: Session, user_id: int) -> ResumeChat:
    since = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    records = list(
        db.scalars(
            select(ResumeChatMessageRecord)
            .where(ResumeChatMessageRecord.user_id == user_id)
            .order_by(ResumeChatMessageRecord.id)
        )
    )
    sent_today = sum(1 for m in records if m.role == "user" and _utc(m.created_at) >= since)
    edits_today = sum(
        1
        for at in db.scalars(select(ResumeEditUseRecord.created_at).where(ResumeEditUseRecord.user_id == user_id))
        if _utc(at) >= since
    )
    return ResumeChat(
        messages=[
            ResumeChatMessage(role=m.role, content=m.content, created_at=_utc(m.created_at)) for m in records if not m.cleared
        ],
        left_today=max(0, DAILY_CHAT_LIMIT - sent_today - edits_today),
        daily_limit=DAILY_CHAT_LIMIT,
    )


def _claim_chat(db: Session, user_id: int) -> None:
    """Marks the conversation as waiting on Aivana, unless it already is: one atomic UPDATE,
    so of two messages sent at once only one goes on. 409 for the other."""
    if db.get(ResumeChatState, user_id) is None:
        db.add(ResumeChatState(user_id=user_id))
        db.commit()
    now = datetime.now(timezone.utc)
    claimed = db.execute(
        update(ResumeChatState)
        .where(ResumeChatState.user_id == user_id, or_(ResumeChatState.busy_until.is_(None), ResumeChatState.busy_until < now))
        .values(busy_until=now + BUSY_FOR)
        .execution_options(synchronize_session=False)
    ).rowcount
    db.commit()
    if not claimed:
        raise HTTPException(status_code=409, detail={"message": "Aivana is still answering your last message.", "code": "busy"})


def _release_chat(db: Session, user_id: int) -> None:
    db.execute(update(ResumeChatState).where(ResumeChatState.user_id == user_id).values(busy_until=None))
    db.commit()


@router.get("/chat", response_model=ResumeChat)
def get_chat(user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeChat:
    """The account's conversation about its resume, oldest first, and how many messages are left today."""
    return _chat(db, user.id)


@router.post("/chat", response_model=ResumeChat)
def send_chat(turn: ResumeChatTurn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeChat:
    """The student's message in; the whole conversation, with Aivana's reply, out. Aivana sees
    the resume in use. Nothing is saved (or counted) if it can't answer, so the same message
    can be resent. 429 past the daily limit or while Aivana rate limits; 409 while busy."""
    text, _ = rv.current_resume(db, user.id)
    if not text.strip():
        raise HTTPException(status_code=422, detail={"message": "Upload your resume first, so there's something to talk about.", "code": "no_resume"})
    if _chat(db, user.id).left_today == 0:
        raise HTTPException(
            status_code=429,
            detail={"message": f"That's all {DAILY_CHAT_LIMIT} messages for today. Come back tomorrow.", "code": "daily_limit"},
        )
    _claim_chat(db, user.id)
    history = [resume_ai.Turn(m.role, m.content) for m in _chat(db, user.id).messages] + [resume_ai.Turn("user", turn.content)]
    try:
        reply = resume_ai.coach_reply(text, history)
    except AivanaError as e:
        _release_chat(db, user.id)
        status = 429 if e.status == 429 else 502
        detail = {"message": str(e), "code": e.code, "request_id": e.request_id}
        if e.retry_after_s is not None:
            detail["retry_after_s"] = e.retry_after_s
        raise HTTPException(status_code=status, detail=detail) from e
    except Exception:
        _release_chat(db, user.id)
        raise
    db.add(ResumeChatMessageRecord(user_id=user.id, role="user", content=turn.content))
    db.flush()
    db.add(ResumeChatMessageRecord(user_id=user.id, role="assistant", content=reply))
    db.commit()
    _release_chat(db, user.id)
    return _chat(db, user.id)


@router.post("/editor/edit", response_model=ResumeEditResult)
def edit_draft(body: ResumeEditRequest, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeEditResult:
    """The AI editor carries out an instruction on the draft and returns the result, unsaved.
    One Aivana call, counted toward the daily limit (shared with the Mentor) only when it
    produces a change. 422 `cant_apply` when nothing it returned fits the draft."""
    if _chat(db, user.id).left_today == 0:
        raise HTTPException(
            status_code=429,
            detail={"message": f"That's all {DAILY_CHAT_LIMIT} for today. Come back tomorrow.", "code": "daily_limit"},
        )
    _claim_chat(db, user.id)
    try:
        edits = resume_edit.ai_edits(body.source, body.instruction)
    except AivanaError as e:
        _release_chat(db, user.id)
        status = 429 if e.status == 429 else 502
        detail = {"message": str(e), "code": e.code, "request_id": e.request_id}
        if e.retry_after_s is not None:
            detail["retry_after_s"] = e.retry_after_s
        raise HTTPException(status_code=status, detail=detail) from e
    except Exception:
        _release_chat(db, user.id)
        raise
    new_source, applied = resume_edit.apply_edits(body.source, edits)
    if applied:
        db.add(ResumeEditUseRecord(user_id=user.id))
        db.commit()
    _release_chat(db, user.id)
    if not applied:
        raise HTTPException(
            status_code=422,
            detail={"message": "The editor couldn't make that change. Try saying it another way.", "code": "cant_apply"},
        )
    return ResumeEditResult(
        source=new_source,
        changes=[ResumeEditChange(before=e.find, after=e.replace) for e in applied],
        left_today=_chat(db, user.id).left_today,
    )


@router.delete("/chat", response_model=ResumeChat)
def clear_chat(user: User = Depends(current_user), db: Session = Depends(get_db)) -> ResumeChat:
    """Start over: the conversation is cleared. Today's count stays (it isn't a way around the limit)."""
    db.execute(
        update(ResumeChatMessageRecord).where(ResumeChatMessageRecord.user_id == user.id).values(cleared=True)
    )
    db.commit()
    return _chat(db, user.id)
