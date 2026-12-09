from fastapi import APIRouter, Depends, UploadFile
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app import resume_versions
from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import ProfileRecord
from app.routers.resume import read_upload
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
    """Replaces the signed-in account's profile. A new resume text is also kept as a version."""
    record = db.get(ProfileRecord, user.id)
    old_text = ((record.data or {}).get("resume_text", "") if record else "") or ""
    if profile.resume_text and profile.resume_text != old_text:
        if old_text:
            resume_versions.ensure_first_version(db, user.id)  # keep the one being replaced
        resume_versions.record_version(db, user.id, profile.resume_text, profile.resume_file_name, "upload")
    if record is None:
        db.add(ProfileRecord(user_id=user.id, data=profile.model_dump()))
    else:
        record.data = profile.model_dump()
    db.commit()
    return profile


@router.post("/resume", response_model=ResumeUploadResult)
async def upload_resume(file: UploadFile, user: User = Depends(current_user)) -> ResumeUploadResult:
    """Extracts the text of an uploaded resume without keeping anything; the profile and the
    Resume Studio upload through POST /api/resume/upload, which keeps it as a version."""
    _, text = await read_upload(file)
    return ResumeUploadResult(
        filename=file.filename or "resume",
        text=text[:MAX_RESUME_CHARS],
        truncated=len(text) > MAX_RESUME_CHARS,
    )
