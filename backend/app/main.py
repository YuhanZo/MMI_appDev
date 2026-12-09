from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app import models  # noqa: F401  -- registers tables on Base
from app.auth import models as auth_models  # noqa: F401  -- registers users, auth_sessions
from app.auth import router as auth_router
from app.auth.legacy import drop_unused_legacy_tables
from app.community import models as community_models  # noqa: F401  -- registers the community tables
from app.community import router as community_router
from app.community import moderation as community_moderation
from app.community import notifications as community_notifications
from app.community import reports as community_reports
from app.config import settings
from app.db import Base, engine
from app.migrations import add_missing_columns, rename_old_values
from app.routers import applications, benchmark, coding, interview, jobs, journey, profile, resume, saved_jobs, scenarios


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Fine for the prototype; switch to Alembic migrations once the schema settles.
    drop_unused_legacy_tables(app.state.engine)
    Base.metadata.create_all(bind=app.state.engine)
    add_missing_columns(app.state.engine)
    rename_old_values(app.state.engine)
    yield


app = FastAPI(title="Career Decision Assistant API", version="0.1.0", lifespan=lifespan)
# The one place the app gets its database from; tests replace it with a throwaway engine.
app.state.engine = engine

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(jobs.router)
app.include_router(interview.router)
app.include_router(profile.router)
app.include_router(saved_jobs.router)
app.include_router(benchmark.router)
app.include_router(scenarios.router)
app.include_router(coding.router)
app.include_router(journey.router)
app.include_router(applications.router)
app.include_router(resume.router)
app.include_router(community_router.router)
app.include_router(community_reports.router)
app.include_router(community_moderation.router)
app.include_router(community_notifications.router)


@app.get("/api/health")
def health(request: Request, response: Response) -> dict[str, str]:
    """Runs a real query, so "ok" means backend *and* database are reachable."""
    engine = request.app.state.engine
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError:
        response.status_code = 503
        return {"status": "error", "database": engine.dialect.name}
    return {"status": "ok", "database": engine.dialect.name}