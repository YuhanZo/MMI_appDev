from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import SavedJobRecord
from app.schemas import Job, SavedJob

router = APIRouter(prefix="/api/saved-jobs", tags=["saved jobs"])

MAX_SAVED_JOBS = 500


def _saved(record: SavedJobRecord) -> SavedJob:
    at = record.saved_at  # SQLite gives naive datetimes back; they're stored in UTC
    return SavedJob(job=Job.model_validate(record.job), saved_at=at if at.tzinfo else at.replace(tzinfo=timezone.utc))


@router.get("", response_model=list[SavedJob])
def list_saved(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[SavedJob]:
    """The signed-in account's saved jobs, newest first."""
    records = db.scalars(
        select(SavedJobRecord)
        .where(SavedJobRecord.user_id == user.id)
        .order_by(SavedJobRecord.saved_at.desc(), SavedJobRecord.id.desc())
    )
    return [_saved(r) for r in records]


@router.post("", response_model=SavedJob)
def save_job(job: Job, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)) -> SavedJob:
    """Saves a job; saving one already saved keeps it (and its date) and returns it.
    Job ids can contain '/' and '=', so they travel in the body, not the path."""
    existing = db.scalar(select(SavedJobRecord).where(SavedJobRecord.user_id == user.id, SavedJobRecord.job_id == job.id))
    if existing is not None:
        return _saved(existing)
    count = len(db.scalars(select(SavedJobRecord.id).where(SavedJobRecord.user_id == user.id)).all())
    if count >= MAX_SAVED_JOBS:
        raise HTTPException(
            status_code=409,
            detail={"message": f"You can save up to {MAX_SAVED_JOBS} jobs. Remove some first.", "code": "too_many_saved"},
        )
    record = SavedJobRecord(user_id=user.id, job_id=job.id, job=job.model_dump())
    db.add(record)
    db.commit()
    response.status_code = 201
    return _saved(record)


@router.delete("", status_code=204)
def unsave_job(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Removes a saved job (`?job_id=`); fine if it wasn't saved."""
    db.execute(delete(SavedJobRecord).where(SavedJobRecord.user_id == user.id, SavedJobRecord.job_id == job_id))
    db.commit()
