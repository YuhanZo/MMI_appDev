"""Profile photos. The browser crops and shrinks the picture (256x256) before uploading,
so the backend only checks what it was sent and stores it."""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import AvatarRecord

MAX_AVATAR_BYTES = 2 * 1024 * 1024  # a 256x256 photo is far smaller

# Told apart by the file's first bytes, not its name or the type the browser claims.
_SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
)


def image_type(data: bytes) -> str | None:
    """image/png, image/jpeg or image/webp; None for anything else."""
    for signature, content_type in _SIGNATURES:
        if data.startswith(signature):
            return content_type
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def avatar_url(db: Session, user_id: int) -> str | None:
    """Where the account's photo is served, or None without one. The URL changes with each
    new photo, so browsers never show a cached old one."""
    record = db.get(AvatarRecord, user_id)
    if record is None:
        return None
    updated = record.updated_at
    if updated.tzinfo is None:  # SQLite drops the zone
        updated = updated.replace(tzinfo=timezone.utc)
    return f"/api/profile/avatar?v={int(updated.timestamp() * 1000)}"


def save_avatar(db: Session, user_id: int, data: bytes, content_type: str) -> None:
    record = db.get(AvatarRecord, user_id)
    now = datetime.now(timezone.utc)
    if record is None:
        db.add(AvatarRecord(user_id=user_id, image=data, content_type=content_type, updated_at=now))
    else:
        record.image, record.content_type, record.updated_at = data, content_type, now
    db.commit()
