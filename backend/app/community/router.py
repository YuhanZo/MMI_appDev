"""/api/community: posts in six categories. Anyone can read; writing needs an account,
and only the author can edit or delete a post. Authors are shown by their username, or as
"Anonymous" (identity.py)."""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.deps import current_user, optional_user
from app.auth.models import User
from app.community.identity import ANONYMOUS, author_label
from app.community.moderation import is_moderator
from app.community.models import CommunityComment, CommunityPost, CommunityVote
from app.community.notifications import on_helpful, on_reply, read_for_post
from app.community.notifications import unread_count as unread_notifications
from app.community.reading import NONE, Marks, in_my_topics, mark_read, marks, unread_post_ids
from app.db import get_db
from app.schemas import (
    Comment,
    CommentWrite,
    CommunityIdentity,
    Post,
    PostEdit,
    PostPage,
    PostSection,
    PostSummary,
    CommunityStats,
    PostWrite,
    ReplyTo,
    UnreadCount,
    VoteResult,
)

router = APIRouter(prefix="/api/community", tags=["community"])

# How much one account may post in any 24 hours: enough that nobody normally notices,
# while one person (or a script) can't flood a section. Moderators aren't limited.
MAX_POSTS_PER_DAY = 10
MAX_REPLIES_PER_DAY = 50

# Hot: posts active in the last HOT_DAYS, by replies x2 + Helpful x3 + views / 20. The
# HOT_MARKED hottest get a flame in every list.
HOT_DAYS = 14
HOT_MARKED = 3
HEAT = CommunityPost.comment_count * 2 + CommunityPost.vote_count * 3 + CommunityPost.view_count / 20.0


def _hot_ids(db: Session) -> set[int]:
    """The HOT_MARKED hottest visible posts right now (by the Hot ranking), if any heat at all."""
    since = datetime.now(timezone.utc) - timedelta(days=HOT_DAYS)
    return set(
        db.scalars(
            select(CommunityPost.id)
            .where(CommunityPost.hidden.is_(False), CommunityPost.last_activity_at >= since, HEAT > 0)
            .order_by(HEAT.desc(), CommunityPost.last_activity_at.desc(), CommunityPost.id.desc())
            .limit(HOT_MARKED)
        )
    )

TITLE_CHARS = 120
EXCERPT_CHARS = 200
MAX_PARTICIPANTS = 5


def _bad(status: int, message: str, code: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"message": message, "code": code})


def _utc(at: datetime) -> datetime:
    return at if at.tzinfo else at.replace(tzinfo=timezone.utc)  # SQLite gives naive UTC back


def _shorten(text: str, limit: int) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _title_and_rest(body: str) -> tuple[str, str]:
    """The first line is the title; the rest is the excerpt in lists."""
    first, _, rest = body.strip().partition("\n")
    return _shorten(first, TITLE_CHARS), rest


@router.get("/me", response_model=CommunityIdentity)
def my_identity(user: User = Depends(current_user), db: Session = Depends(get_db)) -> CommunityIdentity:
    """How the signed-in user will appear on a post written now, and whether they moderate."""
    return CommunityIdentity(label=author_label(user), moderator=is_moderator(user))


def _participants(db: Session, posts: list[CommunityPost]) -> dict[int, list[str]]:
    """For each post: its author, then the most recent repliers (each person once), up to five."""
    seen = {post.id: {post.user_id} for post in posts}
    names = {post.id: [post.author_label] for post in posts}
    if not names:
        return names
    replies = db.execute(
        select(CommunityComment.post_id, CommunityComment.user_id, CommunityComment.author_label)
        .where(CommunityComment.post_id.in_(names), CommunityComment.hidden.is_(False))
        .order_by(CommunityComment.created_at.desc(), CommunityComment.id.desc())
    )
    for post_id, user_id, label in replies:
        if user_id not in seen[post_id] and len(names[post_id]) < MAX_PARTICIPANTS:
            seen[post_id].add(user_id)
            names[post_id].append(label)
    return names


def _voted(db: Session, user: User | None, post_ids: list[int]) -> set[int]:
    """The posts among `post_ids` the signed-in user voted helpful."""
    if user is None or not post_ids:
        return set()
    return set(db.scalars(
        select(CommunityVote.post_id).where(CommunityVote.user_id == user.id, CommunityVote.post_id.in_(post_ids))
    ))


def _summary(
    post: CommunityPost, voted: bool, participants: list[str], seen: Marks = NONE, hot: bool = False
) -> PostSummary:
    return PostSummary(
        id=post.id,
        section=post.section,
        title=post.title,
        excerpt=_shorten(_title_and_rest(post.body)[1], EXCERPT_CHARS),
        author=post.author_label,
        votes=post.vote_count,
        comments=post.comment_count,
        views=post.view_count,
        voted=voted,
        pinned=post.pinned,
        participants=participants,
        created_at=_utc(post.created_at),
        last_activity_at=_utc(post.last_activity_at),
        new=seen.new,
        unread=seen.unread,
        read=seen.read,
        hot=hot,
        featured=post.featured,
    )


def _post(db: Session, post: CommunityPost, user: User | None) -> Post:
    seen = marks(db, user, [post])[post.id]
    summary = _summary(
        post, post.id in _voted(db, user, [post.id]), _participants(db, [post])[post.id], seen, post.id in _hot_ids(db)
    )
    return Post(
        **summary.model_dump(),
        body=post.body,
        mine=user is not None and user.id == post.user_id,
        updated_at=_utc(post.updated_at),
    )


def _visible_post(db: Session, post_id: int) -> CommunityPost:
    post = db.get(CommunityPost, post_id)
    if post is None or post.hidden:
        raise _bad(404, "That post doesn't exist or was removed.", "not_found")
    return post


def _own_post(db: Session, post_id: int, user: User) -> CommunityPost:
    post = _visible_post(db, post_id)
    if post.user_id != user.id:
        raise _bad(403, "Only the author can change this post.", "not_yours")
    return post


def _like(text: str) -> str:
    """A LIKE pattern matching `text` anywhere, with LIKE's own wildcards taken literally."""
    escaped = text.lower().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("/posts", response_model=PostPage)
def list_posts(
    section: PostSection | None = None,
    q: str = Query(default="", max_length=200),
    sort: Literal["latest", "hot", "new", "top"] = "latest",
    view: Literal["all", "unread", "mine", "featured"] = "all",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=50),
    user: User | None = Depends(optional_user),
    db: Session = Depends(get_db),
) -> PostPage:
    """Posts by latest activity (pinned ones first), hottest (sort=hot: active in the last
    HOT_DAYS, by replies x2 + Helpful x3 + views / 20), newest (sort=new) or most helpful
    (sort=top), in one section or all, matching the search text if given. In the plain
    Latest list a pinned post (like the community's rules) shows in every section.
    `view=unread` keeps the signed-in user's tracked posts with unread replies, `view=mine`
    the posts they wrote or replied to (401 signed out); `section` still applies."""
    query = select(CommunityPost).where(CommunityPost.hidden.is_(False))
    if view == "featured":  # moderators' picks, open to everyone
        query = query.where(CommunityPost.featured.is_(True))
    elif view != "all":
        if user is None:
            raise _bad(401, "Sign in first.", "not_signed_in")
        mine = CommunityPost.id.in_(unread_post_ids(db, user)) if view == "unread" else in_my_topics(user)
        query = query.where(mine)
    pinned_everywhere = sort == "latest" and view == "all" and not q.strip()
    if section:
        in_section = CommunityPost.section == section
        query = query.where(or_(in_section, CommunityPost.pinned) if pinned_everywhere else in_section)
    if sort == "hot":
        since = datetime.now(timezone.utc) - timedelta(days=HOT_DAYS)
        query = query.where(CommunityPost.last_activity_at >= since)
    if q.strip():
        pattern = _like(q.strip())
        query = query.where(or_(
            func.lower(CommunityPost.body).like(pattern, escape="\\"),
            func.lower(CommunityPost.author_label).like(pattern, escape="\\"),
        ))
    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0

    newest = (CommunityPost.created_at.desc(), CommunityPost.id.desc())
    order = {
        "latest": (CommunityPost.pinned.desc(), CommunityPost.last_activity_at.desc(), *newest),
        "hot": (HEAT.desc(), CommunityPost.last_activity_at.desc(), *newest),
        "new": newest,
        "top": (CommunityPost.vote_count.desc(), *newest),
    }[sort]
    if sort == "latest" and view != "all":
        order = (CommunityPost.last_activity_at.desc(), *newest)  # pinned posts aren't put first here
    posts = list(db.scalars(query.order_by(*order).offset(offset).limit(limit)))
    voted = _voted(db, user, [p.id for p in posts])
    participants = _participants(db, posts)
    seen = marks(db, user, posts)
    hot = _hot_ids(db)
    return PostPage(
        items=[_summary(p, p.id in voted, participants[p.id], seen[p.id], p.id in hot) for p in posts], total=total
    )


@router.get("/stats", response_model=CommunityStats)
def stats(db: Session = Depends(get_db)) -> CommunityStats:
    """For the line under the page title: visible topics, the people who have posted or
    replied, and topics started in the last 7 days. Open to everyone."""
    visible = CommunityPost.hidden.is_(False)
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    writers = select(CommunityPost.user_id).where(visible).union(
        select(CommunityComment.user_id).where(CommunityComment.hidden.is_(False))
    )
    return CommunityStats(
        topics=db.scalar(select(func.count()).select_from(CommunityPost).where(visible)) or 0,
        members=db.scalar(select(func.count()).select_from(writers.subquery())) or 0,
        this_week=db.scalar(select(func.count()).select_from(CommunityPost).where(visible, CommunityPost.created_at >= week_ago)) or 0,
    )


@router.get("/unread", response_model=UnreadCount)
def unread_count(user: User = Depends(current_user), db: Session = Depends(get_db)) -> UnreadCount:
    """How many posts the signed-in user tracks have unread replies, and how many of their
    notifications are unread (for badges)."""
    return UnreadCount(topics=len(unread_post_ids(db, user)), notifications=unread_notifications(db, user))


def _check_daily_limit(db: Session, user: User, model: type, limit: int, what: str) -> None:
    if is_moderator(user):
        return
    since = datetime.now(timezone.utc) - timedelta(days=1)
    recent = db.scalar(select(func.count()).select_from(model).where(model.user_id == user.id, model.created_at > since)) or 0
    if recent >= limit:
        raise _bad(429, f"You can post {limit} {what} a day. Try again tomorrow.", "daily_limit")


@router.post("/posts", response_model=Post, status_code=201)
def create_post(req: PostWrite, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Post:
    _check_daily_limit(db, user, CommunityPost, MAX_POSTS_PER_DAY, "topics")
    title, _ = _title_and_rest(req.body)
    label = ANONYMOUS if req.anonymous else author_label(user)
    post = CommunityPost(user_id=user.id, section=req.section, title=title, body=req.body, author_label=label)
    db.add(post)
    db.flush()
    mark_read(db, user, post.id)
    db.commit()
    db.refresh(post)
    return _post(db, post, user)


@router.get("/posts/{post_id}", response_model=Post)
def get_post(post_id: int, user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> Post:
    """Opening a post counts as a view (every time: there are no per-person views), and
    for the signed-in user marks it read up to its newest reply."""
    post = _visible_post(db, post_id)
    db.execute(update(CommunityPost).where(CommunityPost.id == post_id).values(view_count=CommunityPost.view_count + 1))
    if user is not None:
        mark_read(db, user, post_id)
        read_for_post(db, user, post_id)
    db.commit()
    db.refresh(post)
    return _post(db, post, user)


@router.put("/posts/{post_id}", response_model=Post)
def edit_post(post_id: int, req: PostEdit, user: User = Depends(current_user), db: Session = Depends(get_db)) -> Post:
    """Replaces the text (its section, votes and replies stay)."""
    post = _own_post(db, post_id, user)
    post.title, _ = _title_and_rest(req.body)
    post.body = req.body
    post.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(post)
    return _post(db, post, user)


@router.delete("/posts/{post_id}", status_code=204)
def delete_post(post_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    db.delete(_own_post(db, post_id, user))
    db.commit()


# --- Votes ---


def _vote_result(db: Session, post_id: int, user: User) -> VoteResult:
    votes = db.scalar(select(CommunityPost.vote_count).where(CommunityPost.id == post_id)) or 0
    return VoteResult(votes=votes, voted=post_id in _voted(db, user, [post_id]))


@router.post("/posts/{post_id}/vote", response_model=VoteResult)
def vote(post_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> VoteResult:
    """Marks the post helpful; again changes nothing. Not on your own post."""
    post = _visible_post(db, post_id)
    if post.user_id == user.id:
        raise _bad(409, "You can't vote for your own post.", "own_post")
    db.add(CommunityVote(post_id=post_id, user_id=user.id))
    try:
        db.flush()
    except IntegrityError:  # already voted
        db.rollback()
        return _vote_result(db, post_id, user)
    db.execute(update(CommunityPost).where(CommunityPost.id == post_id).values(vote_count=CommunityPost.vote_count + 1))
    on_helpful(db, post, user)
    db.commit()
    return _vote_result(db, post_id, user)


@router.delete("/posts/{post_id}/vote", response_model=VoteResult)
def unvote(post_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> VoteResult:
    """Takes the vote back; fine if there was none."""
    _visible_post(db, post_id)
    removed = db.execute(
        delete(CommunityVote).where(CommunityVote.post_id == post_id, CommunityVote.user_id == user.id)
    ).rowcount
    if removed:
        db.execute(update(CommunityPost).where(CommunityPost.id == post_id).values(vote_count=CommunityPost.vote_count - 1))
    db.commit()
    return _vote_result(db, post_id, user)


# --- Replies (comments) ---


QUOTE_CHARS = 80


def _reply_to(target_id: int | None, targets: dict[int, CommunityComment]) -> ReplyTo | None:
    """What a reply answers, as shown above it; a deleted or hidden target shows as removed."""
    if target_id is None:
        return None
    target = targets.get(target_id)
    if target is None or target.hidden:
        return ReplyTo(id=target_id, removed=True)
    return ReplyTo(id=target.id, author=target.author_label, excerpt=_shorten(target.body, QUOTE_CHARS))


def _targets(db: Session, comments: list[CommunityComment]) -> dict[int, CommunityComment]:
    """The replies these replies answer, by id (hidden ones too; deleted ones are missing)."""
    ids = {c.reply_to_id for c in comments if c.reply_to_id is not None}
    if not ids:
        return {}
    return {c.id: c for c in db.scalars(select(CommunityComment).where(CommunityComment.id.in_(ids)))}


def _comment(comment: CommunityComment, user: User | None, targets: dict[int, CommunityComment]) -> Comment:
    return Comment(
        id=comment.id,
        author=comment.author_label,
        body=comment.body,
        mine=user is not None and user.id == comment.user_id,
        created_at=_utc(comment.created_at),
        reply_to=_reply_to(comment.reply_to_id, targets),
    )


@router.get("/posts/{post_id}/comments", response_model=list[Comment])
def list_comments(
    post_id: int, user: User | None = Depends(optional_user), db: Session = Depends(get_db)
) -> list[Comment]:
    """The post's replies, oldest first."""
    _visible_post(db, post_id)
    rows = list(
        db.scalars(
            select(CommunityComment)
            .where(CommunityComment.post_id == post_id, CommunityComment.hidden.is_(False))
            .order_by(CommunityComment.created_at, CommunityComment.id)
        )
    )
    targets = _targets(db, rows)
    return [_comment(c, user, targets) for c in rows]


@router.post("/posts/{post_id}/comments", response_model=Comment, status_code=201)
def add_comment(
    post_id: int, req: CommentWrite, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> Comment:
    post = _visible_post(db, post_id)
    if req.reply_to is not None:
        target = db.get(CommunityComment, req.reply_to)
        if target is None or target.post_id != post_id or target.hidden:
            raise _bad(422, "That reply isn't in this topic any more.", "bad_reply_to")
    _check_daily_limit(db, user, CommunityComment, MAX_REPLIES_PER_DAY, "replies")
    comment = CommunityComment(
        post_id=post_id,
        user_id=user.id,
        body=req.body,
        author_label=ANONYMOUS if req.anonymous else author_label(user),
        reply_to_id=req.reply_to,
    )
    db.add(comment)
    db.execute(
        update(CommunityPost)
        .where(CommunityPost.id == post_id)
        .values(comment_count=CommunityPost.comment_count + 1, last_activity_at=datetime.now(timezone.utc))
    )
    db.flush()
    mark_read(db, user, post_id)  # replying means having read the post so far
    on_reply(db, post, comment)
    db.commit()
    db.refresh(comment)
    return _comment(comment, user, _targets(db, [comment]))


@router.delete("/comments/{comment_id}", status_code=204)
def delete_comment(comment_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """The author deletes their own reply."""
    comment = db.get(CommunityComment, comment_id)
    if comment is None or comment.hidden:
        raise _bad(404, "That comment doesn't exist or was removed.", "not_found")
    if comment.user_id != user.id:
        raise _bad(403, "Only the author can delete this comment.", "not_yours")
    db.execute(
        update(CommunityPost).where(CommunityPost.id == comment.post_id).values(comment_count=CommunityPost.comment_count - 1)
    )
    db.delete(comment)
    db.commit()
