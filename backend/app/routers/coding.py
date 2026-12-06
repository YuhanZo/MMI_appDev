"""Coding interview: pick a problem, code in the editor, talk it through with an AI
interviewer, then get scored. Sessions and messages are stored, so a reload resumes."""

import random
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app import coding_ai
from app.aivana import AivanaError
from app.coding_problems import BY_ID, PROBLEMS, CodingProblem
from app.auth.deps import current_user, optional_user
from app.auth.models import User
from app.db import get_db
from app.models import CodingMessageRecord, CodingSessionRecord
from app.schemas import (
    CodingFeedback,
    CodingFinish,
    CodingMessage,
    CodingProblemInfo,
    CodingSession,
    CodingSessionCreate,
    CodingTurn,
    SOLVED_SCORE,
)

router = APIRouter(prefix="/api/coding", tags=["coding"])

# How long one request may hold a session while it waits on the AI (the client's budget
# for one action is 90 s); after that the hold lapses, so a crashed request can't lock it.
BUSY_FOR = timedelta(seconds=120)


def _info(problem: CodingProblem, best_score: int | None = None) -> CodingProblemInfo:
    return CodingProblemInfo(
        id=problem.id,
        title=problem.title,
        difficulty=problem.difficulty,
        topic_id=problem.topic_id,
        topic=problem.topic,
        statement=problem.statement,
        best_score=best_score,
        solved=best_score is not None and best_score >= SOLVED_SCORE,
    )


def _session(record: CodingSessionRecord) -> CodingSession:
    return CodingSession(
        session_id=record.id,
        problem=_info(BY_ID[record.problem_id]),
        language=record.language,
        status=record.status,
        code=record.code,
        messages=[CodingMessage(role=m.role, content=m.content, created_at=m.created_at) for m in record.messages],
        feedback=CodingFeedback.model_validate(record.feedback) if record.feedback else None,
    )


def _record(db: Session, session_id: str, user: User) -> CodingSessionRecord:
    """The signed-in user's coding interview; 404 for anyone else's, as if it didn't exist."""
    record = db.get(CodingSessionRecord, session_id)
    if record is None or record.problem_id not in BY_ID or record.user_id != user.id:
        raise HTTPException(status_code=404, detail={"message": "Coding interview not found", "code": "not_found"})
    return record


def _turns(record: CodingSessionRecord) -> list[coding_ai.Turn]:
    return [coding_ai.Turn(m.role, m.content) for m in record.messages]


def _claim(db: Session, session_id: str, user: User) -> None:
    """Marks the session busy if it is active and not already busy, in one atomic UPDATE,
    so of two simultaneous requests only one goes on to call the AI. 409 for the other."""
    now = datetime.now(timezone.utc)
    claimed = db.execute(
        update(CodingSessionRecord)
        .where(
            CodingSessionRecord.id == session_id,
            CodingSessionRecord.status == "active",
            or_(CodingSessionRecord.busy_until.is_(None), CodingSessionRecord.busy_until < now),
        )
        .values(busy_until=now + BUSY_FOR)
        # The database decides; loaded objects are refreshed by the caller.
        .execution_options(synchronize_session=False)
    ).rowcount
    db.commit()
    if not claimed:
        record = _record(db, session_id, user)  # 404 if it doesn't exist
        db.refresh(record)
        if record.status != "active":
            raise HTTPException(status_code=409, detail={"message": "This interview has ended", "code": "ended"})
        raise HTTPException(
            status_code=409,
            detail={"message": "The interviewer is still answering your last message", "code": "busy"},
        )


def _release(db: Session, record: CodingSessionRecord) -> None:
    record.busy_until = None
    db.commit()


def _aivana_failed(error: AivanaError) -> HTTPException:
    """429 with how long to wait when Aivana is rate limiting; 502 otherwise."""
    status = 429 if error.status == 429 else 502
    detail = {"message": str(error), "code": error.code, "request_id": error.request_id}
    if error.retry_after_s is not None:
        detail["retry_after_s"] = error.retry_after_s
    return HTTPException(status_code=status, detail=detail)


@router.get("/problems", response_model=list[CodingProblemInfo])
def list_problems(user: User | None = Depends(optional_user), db: Session = Depends(get_db)) -> list[CodingProblemInfo]:
    """Every problem, with the signed-in user's best overall score on it (none signed out)."""
    best: dict[str, int] = {}
    scored = (
        db.execute(
            select(CodingSessionRecord.problem_id, CodingSessionRecord.feedback).where(
                CodingSessionRecord.user_id == user.id, CodingSessionRecord.feedback.is_not(None)
            )
        )
        if user
        else []
    )
    for problem_id, feedback in scored:
        overall = (feedback or {}).get("overall")
        if isinstance(overall, int):
            best[problem_id] = max(best.get(problem_id, 0), overall)
    return [_info(p, best.get(p.id)) for p in PROBLEMS]


@router.post("/sessions", response_model=CodingSession, status_code=201)
def create_session(
    req: CodingSessionCreate, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> CodingSession:
    """Starts an interview on the chosen problem (or a random one) with the interviewer's
    opening line. No AI call: the opening is fixed."""
    if req.problem_id is None:
        problem = random.choice(PROBLEMS)
    elif req.problem_id in BY_ID:
        problem = BY_ID[req.problem_id]
    else:
        raise HTTPException(status_code=422, detail={"message": "Unknown problem", "code": "unknown_problem"})
    record = CodingSessionRecord(user_id=user.id, problem_id=problem.id, language=req.language)
    record.messages.append(CodingMessageRecord(role="interviewer", content=coding_ai.opening_message(problem)))
    db.add(record)
    db.commit()
    db.refresh(record)
    return _session(record)


@router.get("/sessions/{session_id}", response_model=CodingSession)
def get_session(session_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> CodingSession:
    return _session(_record(db, session_id, user))


@router.post("/sessions/{session_id}/messages", response_model=CodingMessage)
def send_message(
    session_id: str, turn: CodingTurn, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> CodingMessage:
    """The candidate's message and current code in; the interviewer's reply out. Nothing
    is saved if the interviewer can't answer, so the same message can simply be resent.
    One message at a time per interview: 409 while the previous one is being answered."""
    _record(db, session_id, user)  # 404 before anything else for someone else's
    _claim(db, session_id, user)
    record = _record(db, session_id, user)
    db.refresh(record)
    history = _turns(record) + [coding_ai.Turn("candidate", turn.content)]
    try:
        reply = coding_ai.interviewer_reply(BY_ID[record.problem_id], turn.language, turn.code, history)
    except AivanaError as e:
        _release(db, record)
        raise _aivana_failed(e) from e
    except Exception:
        _release(db, record)
        raise
    record.code = turn.code
    record.language = turn.language
    record.messages.append(CodingMessageRecord(role="candidate", content=turn.content))
    answer = CodingMessageRecord(role="interviewer", content=reply)
    record.messages.append(answer)
    record.busy_until = None
    db.commit()
    db.refresh(answer)
    return CodingMessage(role=answer.role, content=answer.content, created_at=answer.created_at)


@router.post("/sessions/{session_id}/finish", response_model=CodingFeedback)
def finish(
    session_id: str, req: CodingFinish, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> CodingFeedback:
    """Ends the interview and scores it. Ending again returns the same assessment; while a
    message or another finish is still with the AI, 409."""
    record = _record(db, session_id, user)
    if record.feedback:
        return CodingFeedback.model_validate(record.feedback)
    try:
        _claim(db, session_id, user)
    except HTTPException as e:
        db.refresh(record)
        if record.feedback:  # scored by a request that finished meanwhile
            return CodingFeedback.model_validate(record.feedback)
        raise e
    db.refresh(record)
    try:
        feedback = coding_ai.evaluate(BY_ID[record.problem_id], req.language, req.code, _turns(record))
    except AivanaError as e:
        _release(db, record)
        raise _aivana_failed(e) from e
    except Exception:
        _release(db, record)
        raise
    record.code = req.code
    record.language = req.language
    record.feedback = feedback.model_dump()
    record.status = "completed"
    record.busy_until = None
    db.commit()
    return feedback
