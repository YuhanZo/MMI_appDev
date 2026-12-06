"""How people appear in the community: never by username, but the way Blind shows a
company instead of a name. The label comes from the author's Profile when they post
(target role and school), and is kept with the post, so later Profile edits don't
change old posts. With nothing in the Profile, they are "Anonymous"."""

from sqlalchemy.orm import Session

from app.auth.models import User
from app.models import ProfileRecord

ANONYMOUS = "Anonymous"


def label_for(profile: dict | None) -> str:
    """"Software Engineer · The Ohio State University", or whichever of the two is there."""
    profile = profile or {}
    parts = [str(profile.get(key, "")).strip() for key in ("target_role", "university")]
    parts = [p for p in parts if p]
    if not parts and str(profile.get("major", "")).strip():
        parts = [str(profile["major"]).strip()]
    return " · ".join(parts)[:200] or ANONYMOUS


def author_label(db: Session, user: User) -> str:
    record = db.get(ProfileRecord, user.id)
    return label_for(record.data if record else None)
