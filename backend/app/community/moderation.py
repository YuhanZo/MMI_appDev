"""Moderators (COMMUNITY_MODERATORS in backend/.env) review reports and hide or pin."""

from collections import Counter
from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.community.models import CommunityComment, CommunityPost, CommunityReport
from app.community.reports import hide_comment, show_comment
from app.config import settings
from app.db import get_db
from app.schemas import ModerationAction, ReportedItem

router = APIRouter(prefix="/api/community", tags=["community"])


def is_moderator(user: User | None) -> bool:
    return user is not None and user.username.lower() in settings.moderator_names


def current_moderator(user: User = Depends(current_user)) -> User:
    if not is_moderator(user):
        raise HTTPException(status_code=403, detail={"message": "Only moderators can do that.", "code": "not_moderator"})
    return user


def _short(text: str, limit: int = 300) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


@router.get("/reports", response_model=list[ReportedItem])
def open_reports(_: User = Depends(current_moderator), db: Session = Depends(get_db)) -> list[ReportedItem]:
    """Every post and reply with open reports: most reporters first, then the latest."""
    groups: dict[tuple[str, int], list[CommunityReport]] = {}
    for r in db.scalars(select(CommunityReport).where(CommunityReport.status == "open")):
        key = ("post", r.post_id) if r.post_id is not None else ("reply", r.comment_id)
        groups.setdefault(key, []).append(r)

    items = []
    for (kind, target_id), reports in groups.items():
        if kind == "post":
            post = db.get(CommunityPost, target_id)
            if post is None:
                continue
            text, author, hidden = post.body, post.author_label, post.hidden
        else:
            comment = db.get(CommunityComment, target_id)
            if comment is None:
                continue
            post = db.get(CommunityPost, comment.post_id)
            text, author, hidden = comment.body, comment.author_label, comment.hidden
        latest = max(r.created_at for r in reports)
        items.append(
            ReportedItem(
                kind=kind,
                id=target_id,
                post_id=post.id,
                title=post.title,
                text=_short(text),
                author=author,
                hidden=hidden,
                reporters=len({r.user_id for r in reports}),
                reasons=dict(Counter(r.reason for r in reports)),
                notes=[r.note for r in reports if r.note],
                last_reported_at=latest if latest.tzinfo else latest.replace(tzinfo=timezone.utc),
            )
        )
    return sorted(items, key=lambda i: (-i.reporters, -i.last_reported_at.timestamp()))


def _resolve(db: Session, kind: str, target_id: int, status: str) -> None:
    column = CommunityReport.post_id if kind == "post" else CommunityReport.comment_id
    db.execute(update(CommunityReport).where(column == target_id, CommunityReport.status == "open").values(status=status))


@router.post("/moderate", status_code=204)
def moderate(req: ModerationAction, _: User = Depends(current_moderator), db: Session = Depends(get_db)) -> None:
    """hide: gone for everyone, its reports resolved. dismiss: its reports dropped, and back
    on show if reports had hidden it (not if a moderator had). pin / unpin, feature /
    unfeature: posts only."""
    target = db.get(CommunityPost if req.kind == "post" else CommunityComment, req.id)
    if target is None:
        raise HTTPException(status_code=404, detail={"message": "That doesn't exist.", "code": "not_found"})
    if req.action in ("pin", "unpin", "feature", "unfeature"):
        if req.kind != "post":
            raise HTTPException(
                status_code=422, detail={"message": "Only posts can be pinned or featured.", "code": "not_a_post"}
            )
        if req.action in ("pin", "unpin"):
            target.pinned = req.action == "pin"
        else:
            target.featured = req.action == "feature"
    elif req.action == "hide":
        if isinstance(target, CommunityComment):
            hide_comment(db, target)
        else:
            target.hidden = True
        _resolve(db, req.kind, req.id, "hidden")
    else:  # dismiss
        column = CommunityReport.post_id if req.kind == "post" else CommunityReport.comment_id
        open_reports = db.scalar(
            select(CommunityReport.id).where(column == req.id, CommunityReport.status == "open").limit(1)
        )
        # Hidden with open reports means reports hid it; a moderator's hide resolved them.
        if target.hidden and open_reports is not None:
            if isinstance(target, CommunityComment):
                show_comment(db, target)
            else:
                target.hidden = False
        _resolve(db, req.kind, req.id, "dismissed")
    db.commit()
