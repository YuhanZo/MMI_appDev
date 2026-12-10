"""Resume versions: every change to an account's resume text is kept as a snapshot.

The resume in use stays the profile's resume_text (fit analysis and interviews read it);
this module records each new text, and can make any snapshot the one in use again.
An uploaded PDF is kept with its version so the studio can show it as it looks; edits
and restores point at the PDF they came from rather than copying it.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ProfileRecord, ResumeCurrentRecord, ResumeVersionRecord
from app.schemas import CareerProfile

MAX_VERSIONS = 50  # per account; past it, the oldest go
MAX_PDFS = 20  # newest uploads whose PDF is kept; older ones keep only their text


def current_resume(db: Session, user_id: int) -> tuple[str, str]:
    """The resume in use: (text, file name), empty when there is none."""
    record = db.get(ProfileRecord, user_id)
    if record is None:
        return "", ""
    data = record.data or {}
    return data.get("resume_text", "") or "", data.get("resume_file_name", "") or ""


def set_current_resume(db: Session, user_id: int, text: str, file_name: str) -> None:
    """Makes `text` the resume in use, creating the profile if the account has none yet."""
    record = db.get(ProfileRecord, user_id)
    if record is None:
        db.add(ProfileRecord(user_id=user_id, data=CareerProfile(resume_text=text, resume_file_name=file_name).model_dump()))
    else:
        record.data = {**(record.data or {}), "resume_text": text, "resume_file_name": file_name}


def versions(db: Session, user_id: int) -> list[ResumeVersionRecord]:
    """Newest first."""
    return list(
        db.scalars(
            select(ResumeVersionRecord)
            .where(ResumeVersionRecord.user_id == user_id)
            .order_by(ResumeVersionRecord.created_at.desc(), ResumeVersionRecord.id.desc())
        )
    )


def has_pdf(db: Session, version: ResumeVersionRecord) -> bool:
    if version.pdf_version_id is None:
        return False
    holder = db.get(ResumeVersionRecord, version.pdf_version_id)
    return holder is not None and holder.pdf is not None


def record_version(
    db: Session,
    user_id: int,
    text: str,
    file_name: str,
    source: str,
    note: str = "",
    pdf: bytes | None = None,
    pdf_version_id: int | None = None,
    typst_source: str | None = None,
) -> ResumeVersionRecord:
    """Keeps a snapshot of `text` (with its PDF, or a pointer to the one it shows) as the
    version in use, drops the oldest past MAX_VERSIONS (never the one in use) and the PDFs
    past MAX_PDFS. The caller commits."""
    version = ResumeVersionRecord(
        user_id=user_id, text=text, file_name=file_name, source=source, note=note, pdf=pdf, typst_source=typst_source
    )
    db.add(version)
    db.flush()
    version.pdf_version_id = version.id if pdf is not None else pdf_version_id
    set_current_version(db, user_id, version.id)
    newest = versions(db, user_id)
    for old in newest[MAX_VERSIONS:]:
        db.delete(old)
    for old in [v for v in newest if v.pdf is not None][MAX_PDFS:]:
        old.pdf = None
    return version


def ensure_first_version(db: Session, user_id: int) -> None:
    """An account with a resume from before versions were kept gets it as its first version."""
    text, file_name = current_resume(db, user_id)
    if text and db.scalar(select(ResumeVersionRecord.id).where(ResumeVersionRecord.user_id == user_id).limit(1)) is None:
        record_version(db, user_id, text, file_name, "upload")
        db.commit()


def set_current_version(db: Session, user_id: int, version_id: int) -> None:
    """Marks the version in use. The caller sets the profile's text and commits."""
    record = db.get(ResumeCurrentRecord, user_id)
    if record is None:
        db.add(ResumeCurrentRecord(user_id=user_id, version_id=version_id))
    else:
        record.version_id = version_id


def current_version(db: Session, user_id: int, newest_first: list[ResumeVersionRecord]) -> ResumeVersionRecord | None:
    """The version in use: the one marked, if its text is still the resume in use; otherwise
    (accounts from before versions were marked, or a resume changed some other way) the
    newest version with that text."""
    text, _ = current_resume(db, user_id)
    if not text:
        return None
    marked = db.get(ResumeCurrentRecord, user_id)
    if marked is not None:
        chosen = next((v for v in newest_first if v.id == marked.version_id), None)
        if chosen is not None and chosen.text == text:
            return chosen
    return next((v for v in newest_first if v.text == text), None)
