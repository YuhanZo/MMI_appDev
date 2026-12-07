from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Anchor paths to backend/, not the directory uvicorn happens to be started from.
BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore", str_strip_whitespace=True)

    # SQLite by default so the app runs with no local server.
    # Postgres: postgresql+psycopg://user:pass@localhost:5432/career_assistant
    database_url: str = f"sqlite:///{BACKEND_DIR / 'dev.db'}"

    cors_origins: str = "http://localhost:5173"

    # Send the sign-in cookie over HTTPS only. Leave off for local http://localhost;
    # turn on wherever the app is served over HTTPS.
    session_cookie_secure: bool = False
    # Lax suits a frontend and API on the same site (as in development). If they are
    # served from different sites (e.g. app.vercel.app and api.onrender.com), the
    # browser only sends the cookie with "none", which needs SESSION_COOKIE_SECURE=true.
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"

    # Usernames that moderate the community (review reports, hide, pin), comma-separated.
    community_moderators: str = ""

    # mock: canned responses from mock_data.py, no key needed (default).
    # live: real Aivana MMI calls, which need a key and base URL.
    aivana_mode: Literal["mock", "live"] = "mock"
    aivana_api_key: str = ""
    aivana_base_url: str = ""

    # mock: canned jobs from mock_data.py, no key needed (default).
    # jsearch: real listings from the JSearch API, which needs a key.
    job_api_mode: Literal["mock", "jsearch"] = "mock"
    jsearch_api_key: str = ""

    # The general model the Benchmark tab compares Aivana with, over an
    # OpenAI-compatible chat API (Gemini by default).
    # mock: canned answers, no key needed (default). live: real calls.
    baseline_mode: Literal["mock", "live"] = "mock"
    baseline_api_key: str = ""
    baseline_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai"
    baseline_model: str = "gemini-3.5-flash"
    # USD per million tokens, from the provider's price list; unset means cost isn't shown.
    baseline_price_in_per_m: float | None = None
    baseline_price_out_per_m: float | None = None
    # The Scenario Test's judge: the baseline provider, with this model. Empty means
    # baseline_model. A stronger model judges more reliably than a fast one.
    judge_model: str = ""

    @model_validator(mode="after")
    def _modes_need_credentials(self) -> "Settings":
        # Fail at startup with a clear message rather than on the first request.
        if self.aivana_mode == "live" and not (self.aivana_api_key and self.aivana_base_url):
            raise ValueError("AIVANA_MODE=live needs AIVANA_API_KEY and AIVANA_BASE_URL in backend/.env")
        if self.job_api_mode == "jsearch" and not self.jsearch_api_key:
            raise ValueError("JOB_API_MODE=jsearch needs JSEARCH_API_KEY in backend/.env")
        if self.baseline_mode == "live" and not self.baseline_api_key:
            raise ValueError("BASELINE_MODE=live needs BASELINE_API_KEY in backend/.env")
        if self.session_cookie_samesite == "none" and not self.session_cookie_secure:
            raise ValueError("SESSION_COOKIE_SAMESITE=none needs SESSION_COOKIE_SECURE=true (browsers reject it otherwise)")
        return self

    @property
    def moderator_names(self) -> set[str]:
        return {n.strip().lower() for n in self.community_moderators.split(",") if n.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
