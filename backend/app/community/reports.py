"""Reports: members flag posts and replies that break the community's rules. Enough
reports from different people hide the content until a moderator looks at it."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.community.models import CommunityComment, CommunityPost, CommunityReport
from app.db import get_db
from app.schemas import ReportResult, ReportWrite

router = APIRouter(prefix="/api/community", tags=["community"])

# Open reports from this many different people hide the content, pending a moderator.
AUTO_HIDE_REPORTS = 3


def _bad(status: int, message: str, code: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"message": message, "code": code})


def hide_comment(db: Session, comment: CommunityComment) -> None:
    """Hides a reply and takes it out of its post's reply count. The hide is one guarded
    UPDATE, so of two requests hiding the same reply at once (two reports crossing the
    threshold together, or a report and a moderator) only one takes it out of the count."""
    hid = db.execute(
        update(CommunityComment)
        .where(CommunityComment.id == comment.id, CommunityComment.hidden.is_(False))
        .values(hidden=True)
        .execution_options(synchronize_session=False)
    ).rowcount
    db.expire(comment, ["hidden"])
    if hid:
        db.execute(
            update(CommunityPost)
            .where(CommunityPost.id == comment.post_id)
            .values(comment_count=CommunityPost.comment_count - 1)
        )


def show_comment(db: Session, comment: CommunityComment) -> None:
    """Shows a hidden reply again and puts it back in the count, guarded the same way."""
    shown = db.execute(
        update(CommunityComment)
        .where(CommunityComment.id == comment.id, CommunityComment.hidden.is_(True))
        .values(hidden=False)
        .execution_options(synchronize_session=False)
    ).rowcount
    db.expire(comment, ["hidden"])
    if shown:
        db.execute(
            update(CommunityPost)
            .where(CommunityPost.id == comment.post_id)
            .values(comment_count=CommunityPost.comment_count + 1)
        )


@router.post("/reports", response_model=ReportResult, status_code=201)
def report(req: ReportWrite, user: User = Depends(current_user), db: Session = Depends(get_db)) -> ReportResult:
    """Flags a post or a reply. Once per person; not your own."""
    if req.post_id is not None:
        target = db.get(CommunityPost, req.post_id)
        same = CommunityReport.post_id == req.post_id
    else:
        target = db.get(CommunityComment, req.comment_id)
        same = CommunityReport.comment_id == req.comment_id
    # A reply under a hidden post is out of sight too, so it can't be reported either.
    gone = target is None or target.hidden or (
        isinstance(target, CommunityComment) and db.get(CommunityPost, target.post_id).hidden
    )
    if gone:
        raise _bad(404, "That doesn't exist or was already removed.", "not_found")
    if target.user_id == user.id:
        mine = "reply" if isinstance(target, CommunityComment) else "post"
        raise _bad(409, f"You can't report your own {mine}.", "own_content")
    if db.scalar(select(CommunityReport.id).where(same, CommunityReport.user_id == user.id)) is not None:
        raise _bad(409, "You've already reported this.", "already_reported")

    db.add(CommunityReport(user_id=user.id, post_id=req.post_id, comment_id=req.comment_id, reason=req.reason, note=req.note))
    db.flush()
    reporters = db.scalar(
        select(func.count(func.distinct(CommunityReport.user_id))).where(same, CommunityReport.status == "open")
    ) or 0
    hidden = reporters >= AUTO_HIDE_REPORTS
    if hidden:
        if isinstance(target, CommunityComment):
            hide_comment(db, target)
        else:
            target.hidden = True
    db.commit()
    return ReportResult(hidden=hidden)
