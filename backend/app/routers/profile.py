import asyncio

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app import resume
from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import ProfileRecord
from app.schemas import MAX_RESUME_CHARS, CareerProfile, ResumeUploadResult

router = APIRouter(prefix="/api/profile", tags=["profile"])


@router.get("", response_model=CareerProfile | None)
def get_profile(user: User = Depends(current_user), db: Session = Depends(get_db)) -> CareerProfile | None:
    """The signed-in account's profile; null until it is first saved."""
    record = db.get(ProfileRecord, user.id)
    if record is None:
        return None
    try:
        return CareerProfile.model_validate(record.data)
    except ValidationError:  # saved under older rules: start over rather than fail
        return None


@router.put("", response_model=CareerProfile)
def save_profile(
    profile: CareerProfile, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> CareerProfile:
    """Replaces the signed-in account's profile."""
    record = db.get(ProfileRecord, user.id)
    if record is None:
        db.add(ProfileRecord(user_id=user.id, data=profile.model_dump()))
    else:
        record.data = profile.model_dump()
    db.commit()
    return profile


@router.post("/resume", response_model=ResumeUploadResult)
async def upload_resume(file: UploadFile, user: User = Depends(current_user)) -> ResumeUploadResult:
    """Extracts the text of an uploaded resume. The file isn't kept: the text is saved
    with the profile (PUT /api/profile) and sent with each fit analysis."""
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

    return ResumeUploadResult(
        filename=file.filename or "resume",
        text=text[:MAX_RESUME_CHARS],
        truncated=len(text) > MAX_RESUME_CHARS,
    )
