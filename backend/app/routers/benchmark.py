import asyncio
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.deps import current_user
from app.auth.models import User
from app.benchmark import ask_aivana, ask_baseline
from app.db import get_db
from app.models import BenchmarkUseRecord
from app.schemas import BenchmarkRequest, BenchmarkResult

router = APIRouter(prefix="/api/benchmark", tags=["benchmark"])

# Each comparison is an Aivana call and a baseline call: signed in, and a few a day each.
DAILY_LIMIT = 10

# Aivana caps requests per minute and at once, so only one comparison runs at a time.
_running = asyncio.Lock()


def _used_today(user: User, db: Session) -> int:
    since = datetime.now(timezone.utc) - timedelta(days=1)
    return db.scalar(
        select(func.count())
        .select_from(BenchmarkUseRecord)
        .where(BenchmarkUseRecord.user_id == user.id, BenchmarkUseRecord.created_at >= since)
    ) or 0


@router.post("/chat", response_model=BenchmarkResult)
async def chat(
    req: BenchmarkRequest, user: User = Depends(current_user), db: Session = Depends(get_db)
) -> BenchmarkResult:
    """The user's prompt, unchanged, to Aivana and the baseline model in parallel.
    Up to DAILY_LIMIT comparisons per account in any 24 hours; a comparison where both
    calls failed doesn't count."""
    if _used_today(user, db) >= DAILY_LIMIT:
        raise HTTPException(
            status_code=429,
            detail={
                "message": f"Daily limit reached ({DAILY_LIMIT} comparisons). Try again tomorrow.",
                "code": "benchmark_daily_limit",
            },
        )
    if _running.locked():
        raise HTTPException(
            status_code=429,
            detail={"message": "A comparison is already running. Wait for it to finish.", "code": "benchmark_busy"},
        )
    async with _running:
        replies = await asyncio.gather(
            asyncio.to_thread(ask_aivana, req.prompt), asyncio.to_thread(ask_baseline, req.prompt)
        )
    if any(r.text is not None for r in replies):
        db.add(BenchmarkUseRecord(user_id=user.id))
        db.commit()
    return BenchmarkResult(replies=list(replies))
