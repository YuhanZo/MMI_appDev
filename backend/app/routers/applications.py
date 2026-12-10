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
from app.schemas import Application, ApplicationInput, ApplicationOrder, ApplicationUpdate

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
        position=record.position,
        created_at=_utc(record.created_at),
        updated_at=_utc(record.updated_at),
    )


def _top_position(user: User, db: Session) -> int | None:
    """A place above every other, once the student has arranged the list; None before that."""
    lowest = db.scalar(select(func.min(ApplicationRecord.position)).where(ApplicationRecord.user_id == user.id))
    return None if lowest is None else lowest - 1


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
    # Once the list has been arranged, a new one goes to the top (under the pinned ones).
    record = ApplicationRecord(user_id=user.id, position=_top_position(user, db), **body.model_dump())
    db.add(record)
    db.commit()
    return _application(record)


@router.put("/order", response_model=list[Application])
def reorder_applications(
    body: ApplicationOrder, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> list[Application]:
    """Saves the order the student dragged the list into: `ids` must be every one of their
    applications, each once. Returns them in that order."""
    records = {r.id: r for r in db.scalars(select(ApplicationRecord).where(ApplicationRecord.user_id == user.id))}
    if len(body.ids) != len(set(body.ids)) or set(body.ids) != set(records):
        raise HTTPException(
            status_code=422,
            detail={"message": "Send each of your applications once, in the new order.", "code": "bad_order"},
        )
    for place, application_id in enumerate(body.ids):
        records[application_id].position = place
        flag_modified(records[application_id], "updated_at")  # moving one isn't an edit
    db.commit()
    return [_application(records[i]) for i in body.ids]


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
            if record.position is not None:  # the top of the pinned ones
                record.position = _top_position(user, db)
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
