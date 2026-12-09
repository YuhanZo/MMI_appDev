from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app import avatars, resume_versions
from app.auth.deps import current_user
from app.auth.models import User
from app.auth.router import account
from app.db import get_db
from app.models import AvatarRecord, ProfileRecord
from app.routers.resume import read_upload
from app.schemas import MAX_RESUME_CHARS, AuthUser, CareerProfile, ResumeUploadResult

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


@router.get("/avatar")
def get_avatar(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Response:
    """The signed-in account's photo; 404 `no_avatar` without one. Cached by the browser:
    a new photo gets a new URL (AuthUser.avatar_url)."""
    record = db.get(AvatarRecord, user.id)
    if record is None:
        raise HTTPException(404, detail={"message": "No profile photo.", "code": "no_avatar"})
    return Response(record.image, media_type=record.content_type, headers={"Cache-Control": "private, max-age=31536000"})


@router.post("/avatar", response_model=AuthUser)
async def upload_avatar(
    file: UploadFile, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> AuthUser:
    """Sets the account's photo (PNG, JPEG or WebP, up to 2 MB) and returns the account
    with its new avatar_url."""
    data = await file.read(avatars.MAX_AVATAR_BYTES + 1)
    if len(data) > avatars.MAX_AVATAR_BYTES:
        raise HTTPException(413, detail={"message": "Photos can be up to 2 MB.", "code": "avatar_too_large"})
    content_type = avatars.image_type(data)
    if content_type is None:
        raise HTTPException(422, detail={"message": "Use a PNG, JPEG or WebP image.", "code": "bad_avatar"})
    avatars.save_avatar(db, user.id, data, content_type)
    return account(db, user)


@router.delete("/avatar", response_model=AuthUser)
def delete_avatar(user: User = Depends(current_user), db: Session = Depends(get_db)) -> AuthUser:
    """Removes the account's photo (also when there was none); initials show again."""
    record = db.get(AvatarRecord, user.id)
    if record is not None:
        db.delete(record)
        db.commit()
    return account(db, user)
