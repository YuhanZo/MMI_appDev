"""The Applications page: job applications an account tracks by hand.

Nothing here is linked to job search or interviews yet; each record is just what the
student typed in, and only they can see it.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.auth.deps import current_user
from app.auth.models import User
from app.db import get_db
from app.models import ApplicationRecord
from app.schemas import Application, ApplicationInput, ApplicationUpdate

router = APIRouter(prefix="/api/applications", tags=["applications"])

MAX_APPLICATIONS = 500


def _utc(at: datetime) -> datetime:
    # SQLite gives naive datetimes back; they're stored in UTC.
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)


def _application(record: ApplicationRecord) -> Application:
    return Application(
        id=record.id,
        company=record.company,
        role=record.role,
        status=record.status,
        applied_on=record.applied_on,
        link=record.link,
        notes=record.notes,
        pinned_at=_utc(record.pinned_at) if record.pinned_at else None,
        created_at=_utc(record.created_at),
        updated_at=_utc(record.updated_at),
    )


def _own(application_id: int, user: User, db: Session) -> ApplicationRecord:
    record = db.get(ApplicationRecord, application_id)
    if record is None or record.user_id != user.id:  # another account's looks the same as none
        raise HTTPException(status_code=404, detail="Application not found")
    return record


@router.get("", response_model=list[Application])
def list_applications(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[Application]:
    """The account's applications, most recently added first (the page sorts them its own way)."""
    records = db.scalars(
        select(ApplicationRecord).where(ApplicationRecord.user_id == user.id).order_by(ApplicationRecord.id.desc())
    )
    return [_application(r) for r in records]


@router.post("", response_model=Application, status_code=201)
def add_application(body: ApplicationInput, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Application:
    count = db.scalar(select(func.count()).select_from(ApplicationRecord).where(ApplicationRecord.user_id == user.id))
    if (count or 0) >= MAX_APPLICATIONS:
        raise HTTPException(
            status_code=409,
            detail={
                "message": f"You can track up to {MAX_APPLICATIONS} applications. Remove some first.",
                "code": "too_many_applications",
            },
        )
    record = ApplicationRecord(user_id=user.id, **body.model_dump())
    db.add(record)
    db.commit()
    return _application(record)


@router.patch("/{application_id}", response_model=Application)
def update_application(
    application_id: int, body: ApplicationUpdate, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> Application:
    """Changes only the fields sent, e.g. `{"status": "interview"}` or `{"pinned": true}`.
    Pinning alone doesn't count as an update: updated_at stays."""
    record = _own(application_id, user, db)
    changes = body.model_dump(exclude_unset=True)
    pinned = changes.pop("pinned", None)
    for field, value in changes.items():
        setattr(record, field, value)
    if pinned is not None:
        if pinned and record.pinned_at is None:  # pinning again keeps its place
            record.pinned_at = datetime.now(timezone.utc)
        elif not pinned:
            record.pinned_at = None
        if not changes:
            flag_modified(record, "updated_at")  # written as it is, so onupdate leaves it
    db.commit()
    return _application(record)


@router.delete("/{application_id}", status_code=204)
def delete_application(application_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    db.delete(_own(application_id, user, db))
    db.commit()
