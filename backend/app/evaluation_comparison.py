"""Resumable dual-model evaluation, isolated from all App endpoints."""

from __future__ import annotations

import hashlib
import json
import math
import random
import re
import shutil
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import httpx

from app import aivana, baseline
from app.config import settings
from app.evaluation_protocol import (
    PROMPT_VERSION, RUBRIC, RUBRIC_VERSION, judge_prompt, mock_judgement,
    recover_judgement, quality_score,
)
from app.scenario_evaluation import EvaluationRunError, compute_dataset_version

SCHEMA_VERSION = 2
MAX_MINUTE_RETRIES = 8
COOLDOWN_PARSER_VERSION = 2


def duration_seconds(value):
    """Parse explicit units, longest first: ms must never be interpreted as m."""
    if not isinstance(value, str):
        return None
    text = value.strip().lower()
    number = r"(?:\d+(?:\.\d+)?|\.\d+)"
    token = rf"({number})\s*(ms|s|m|h)(?![a-z])"
    if not re.fullmatch(rf"(?:{token}\s*)+", text):
        return None
    result = sum(float(amount) * {"ms": .001, "s": 1, "m": 60, "h": 3600}[unit]
                 for amount, unit in re.findall(token, text))
    return result if math.isfinite(result) else None


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def now():
    return datetime.now(timezone.utc).isoformat()


class ProviderFailure(Exception):
    def __init__(self, message, *, status=None, code=None, retry_after=None, request_id=None, limit_scope=None):
        super().__init__(message)
        self.status, self.code = status, code
        self.retry_after, self.request_id = retry_after, request_id
        self.limit_scope = limit_scope


def groq_limit(message, headers):
    """Classify the provider's explicit limit; do not confuse TPD with TPM."""
    lower = message.lower()
    scope = "daily" if re.search(r"per day|\b[tr]pd\b|daily", lower) else (
        "minute" if re.search(r"per minute|\b[tr]pm\b", lower) else "unknown")
    wait = None
    header = headers.get("retry-after", "")
    try:
        numeric = float(header)
        wait = max(0.0, numeric) if math.isfinite(numeric) else None
    except (ValueError, TypeError):
        if header:
            wait = duration_seconds(header)
            if wait is None:
                try:
                    wait = max(0.0, parsedate_to_datetime(header).timestamp() - time.time())
                except (ValueError, TypeError, OverflowError):
                    pass
    match = re.search(r"try again in\s+((?:(?:\d+(?:\.\d+)?|\.\d+)\s*(?:ms|s|m|h)(?![a-z])\s*)+)", lower)
    if match:
        duration = duration_seconds(match.group(1))
        if duration is not None:
            wait = max(wait or 0, duration)
    return scope, wait


def _saved_timestamp(value):
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return stamp.replace(tzinfo=timezone.utc).timestamp() if stamp.tzinfo is None else stamp.timestamp()
    except (AttributeError, ValueError, TypeError, OverflowError):
        return None


def repair_legacy_groq_cooldowns(checkpoint):
    """One-time in-memory migration; keep the old deadline in an audit trail."""
    if checkpoint.get("cooldown_parser_version", 0) >= COOLDOWN_PARSER_VERSION:
        return 0
    repairs = checkpoint.setdefault("cooldown_migrations", [])
    count = 0
    for key, record in checkpoint.get("answers", {}).items():
        if not key.startswith("groq:") or "retry_at" not in record or record.get("status") == "success":
            continue
        attempts = record.get("attempts", [])
        last = attempts[-1] if attempts else {}
        scope, delay = groq_limit(record.get("error") or last.get("error") or "", {})
        if scope != "minute":
            continue
        observed = _saved_timestamp(last.get("started_at"))
        if observed is not None:
            observed += (last.get("latency_ms") or 0) / 1000
        else:
            observed = _saved_timestamp(checkpoint.get("updated_at"))
        old = record.pop("retry_at")
        if observed is not None:
            # Anchor to the historical response, not to today's resume time. The
            # original response headers were not recorded by the legacy runner.
            record["retry_at"] = observed + max(1.0, delay if delay is not None else 60) + 1
        repairs.append({"task": key, "previous_retry_at": old,
                        "corrected_retry_at": record.get("retry_at"),
                        "reason": "Reparsed historical Groq duration with explicit units"})
        count += 1
    limit = checkpoint.get("model_limits", {}).get("groq", {})
    if "retry_at" in limit and limit.get("scope") == "minute":
        _, delay = groq_limit(limit.get("error") or "", {})
        observed = _saved_timestamp(limit.get("observed_at"))
        old = limit.pop("retry_at")
        if observed is not None:
            limit["retry_at"] = observed + max(1.0, delay if delay is not None else 60) + 1
        repairs.append({"task": "model_limits.groq", "previous_retry_at": old,
                        "corrected_retry_at": limit.get("retry_at"),
                        "reason": "Reparsed historical Groq duration with explicit units"})
        count += 1
    checkpoint["cooldown_parser_version"] = COOLDOWN_PARSER_VERSION
    return count


def openai_answer(question, config):
    """Same single user message as baseline.chat; keep Groq's usage and headers."""
    with httpx.Client(timeout=90) as client:
        response = client.post(
            config.groq_base_url.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {config.groq_api_key}"},
            json={"model": config.groq_model,
                  "messages": [{"role": "user", "content": question}]},
        )
    if response.status_code != 200:
        message = baseline._error_message(response)
        scope, retry_after = groq_limit(message, response.headers)
        raise ProviderFailure(
            f"Groq returned {response.status_code}: {message}",
            status=response.status_code,
            retry_after=retry_after, limit_scope=scope if response.status_code == 429 else None,
            request_id=response.headers.get("x-request-id"),
        )
    body = response.json()
    usage = body.get("usage") or {}
    return {"text": body["choices"][0]["message"]["content"], "usage": usage,
            "input_tokens": usage.get("prompt_tokens"),
            "output_tokens": usage.get("completion_tokens"),
            "total_tokens": usage.get("total_tokens"),
            "actual_cost": usage.get("cost"), "cost_unit": "usd" if usage.get("cost") is not None else None,
            "request_id": response.headers.get("x-request-id") or body.get("id"),
            "actual_model": body.get("model"),
            "telemetry": {"system_fingerprint": body.get("system_fingerprint"),
                          "headers": {key: value for key, value in response.headers.items()
                                      if key.startswith(("x-ratelimit", "retry-after"))}}}


def mmi_answer(question):
    # One attempt here; the runner owns the persistent, capped retry budget.
    response = aivana.generate(question, effort="auto", budget=aivana.Budget(calls=1))
    usage = response.get("usage") or {}
    return {"text": response.get("answer"), "usage": usage,
            "input_tokens": usage.get("input_tokens"), "output_tokens": usage.get("output_tokens"),
            "total_tokens": usage.get("total_tokens"), "credits": usage.get("credits"),
            "actual_cost": usage.get("cost_usd"),
            "cost_unit": "usd" if usage.get("cost_usd") is not None else None,
            "request_id": response.get("request_id"),
            "actual_model": response.get("models_used"),
            "telemetry": {key: value for key, value in response.items()
                          if key not in {"answer", "usage", "structured"}}}


class ComparisonRunner:
    def __init__(self, *, scenarios, output_dir, live, config, batch_size=4,
                 models=("mmi", "groq"), resume=False, retry_errors=False,
                 retry_uncertain=False, max_retries=2, reuse_answers=None, progress=print,
                 recover_only=False, judge_only=False):
        if batch_size < 1 or not 0 <= max_retries <= 5:
            raise EvaluationRunError("Batch size must be positive; max retries must be between 0 and 5")
        self.scenarios, self.output_dir = list(scenarios), Path(output_dir)
        self.live, self.config = live, config
        self.batch_size, self.models = batch_size, list(models)
        self.resume, self.retry_errors = resume, retry_errors
        self.retry_uncertain, self.max_retries = retry_uncertain, max_retries
        self.progress, self.reuse_answers = progress, reuse_answers
        self.recover_only = recover_only
        self.judge_only = judge_only
        self.by_id = {scenario.id: scenario for scenario in self.scenarios}
        self.original_path = self.output_dir / "checkpoint.json"
        self.path = self.output_dir / "checkpoint.recovered.json"
        self.answer_config = {
            "dataset_version": compute_dataset_version(self.scenarios),
            "mode": "live" if live else "mock", "prompt_version": PROMPT_VERSION,
            "models": {"mmi": {"model": "aivana-mmi", "endpoint": settings.aivana_base_url,
                               "effort": "auto"},
                       "groq": {"model": config.groq_model, "endpoint": config.groq_base_url}},
            "generation": "provider-defaults", "consistency_repeats": 3,
        }
        self.report_models = list(self.answer_config["models"])
        self.judge_config = {"rubric_version": RUBRIC_VERSION, "rubric_hash": digest(RUBRIC),
                             "model": settings.judge_model or settings.baseline_model,
                             "endpoint": settings.baseline_base_url,
                             "batch_size": batch_size, "blind_protocol": "opaque-group-1",
                             "format_version": "critical-error-id-3"}
        if live and not recover_only:
            if not judge_only and "mmi" in models and not (settings.aivana_api_key and settings.aivana_base_url):
                raise EvaluationRunError("MMI needs AIVANA_API_KEY and AIVANA_BASE_URL")
            if not judge_only and "groq" in models and not config.groq_api_key:
                raise EvaluationRunError("Groq needs GROQ_API_KEY")
            if not settings.baseline_api_key or "generativelanguage.googleapis.com" not in settings.baseline_base_url:
                raise EvaluationRunError("Judge needs a Gemini BASELINE_BASE_URL and BASELINE_API_KEY")
            if not self.judge_config["model"].startswith("gemini"):
                raise EvaluationRunError("JUDGE_MODEL must name a Gemini model")

    def save(self):
        self.checkpoint["updated_at"] = now()
        temporary = self.path.with_suffix(".json.tmp")
        temporary.write_text(json.dumps(self.checkpoint, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(self.path)

    def load(self):
        self.output_dir.mkdir(parents=True, exist_ok=True)
        source_path = self.path if self.path.exists() else self.original_path
        if source_path.exists():
            if not self.resume:
                raise EvaluationRunError("Checkpoint exists; use --resume or another output directory")
            self.checkpoint = json.loads(source_path.read_text(encoding="utf-8"))
            if self.checkpoint.get("schema_version") != SCHEMA_VERSION:
                raise EvaluationRunError("Legacy checkpoint lacks v2 test configuration; use a new run directory")
            if self.checkpoint.get("answer_config") != self.answer_config:
                raise EvaluationRunError("Dataset/model/prompt/mode configuration mismatch; cannot reuse answers")
            if not self.same_rubric(self.checkpoint.get("judge_config", {})):
                # Reuse eligible answers, but never reuse scores from another rubric/model.
                self.checkpoint.setdefault("judge_history", []).append({
                    "config": self.checkpoint["judge_config"], "calls": self.checkpoint["judges"]})
                self.checkpoint["judge_config"] = self.judge_config
                self.checkpoint["judges"] = {}
                self.checkpoint["validated_grades"] = {}
                self.checkpoint["validated_pairs"] = {}
            else:
                # Batch/JSON-format changes do not invalidate legitimate quality scores.
                self.checkpoint["judge_config"] = self.judge_config
        else:
            if self.resume:
                raise EvaluationRunError(f"No checkpoint at {self.path}")
            self.checkpoint = {"schema_version": SCHEMA_VERSION, "created_at": now(),
                               "answer_config": self.answer_config, "judge_config": self.judge_config,
                               "answers": {}, "judges": {}, "judge_history": []}
            if self.reuse_answers:
                source = Path(self.reuse_answers)
                if source.is_dir():
                    source = source / ("checkpoint.recovered.json" if (source / "checkpoint.recovered.json").exists() else "checkpoint.json")
                previous = json.loads(source.read_text(encoding="utf-8"))
                if previous.get("schema_version") != SCHEMA_VERSION or previous.get("answer_config") != self.answer_config:
                    raise EvaluationRunError("Historical answers lack an identical v2 test configuration")
                self.checkpoint["answers"] = previous["answers"]
                self.checkpoint["reused_from"] = str(source.resolve())
                # Deliberately import no previous Judge results.
        for table in (self.checkpoint["answers"], self.checkpoint["judges"]):
            for record in table.values():
                if record.get("status") == "running":
                    record["status"] = "uncertain"
                    record["error"] = "Interrupted after dispatch; result/charge unknown"
                    if record.get("attempts"):
                        record["attempts"][-1]["status"] = "uncertain"
        if source_path.exists():
            # Snapshot the existing sidecar too; original responses/results remain available.
            snapshot_dir = self.output_dir / "checkpoints"
            snapshot_dir.mkdir(exist_ok=True)
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            shutil.copy2(source_path, snapshot_dir / f"{stamp}-{source_path.name}")
        repaired = repair_legacy_groq_cooldowns(self.checkpoint)
        if repaired:
            self.progress(f"[Resume] Corrected {repaired} legacy Groq cooldown records; originals preserved in snapshot")
        self.save()

    def same_rubric(self, config):
        return all(config.get(key) == self.judge_config.get(key) for key in
                   ("rubric_version", "rubric_hash", "model", "endpoint", "blind_protocol"))

    def perform(self, table, key, call):
        record = table.get(key)
        if record and record.get("parse_error") and self.retry_errors:
            record["status"] = "error"
            record["error"] = record["parse_error"]
        if record and record["status"] == "success":
            return record
        if record and record["status"] in {"error", "uncertain"}:
            if not (self.retry_uncertain if record["status"] == "uncertain" else self.retry_errors):
                return record
            record["budget_start"] = len(record["attempts"])
        if record is None:
            record = table[key] = {"status": "pending", "attempts": [], "budget_start": 0}
        def ordinary_attempts():
            return sum(not (attempt.get("http_status") == 429 and attempt.get("limit_scope") == "minute")
                       for attempt in record["attempts"][record["budget_start"]:])

        while ordinary_attempts() <= self.max_retries:
            while record.get("retry_at", 0) > time.time():
                remaining = max(0, record["retry_at"] - time.time())
                self.progress(f"[{key.split(':')[0]}] Rate-limit cooldown: {remaining:.0f}s left; saved progress, waiting")
                time.sleep(min(remaining, 30))
            attempt = {"started_at": now(), "status": "running"}
            record["attempts"].append(attempt)
            record.update(status="running", error=None)
            self.save()  # Before dispatch: do not silently replay in-flight work after a crash.
            started = time.perf_counter()
            try:
                response = call()
                attempt["usage"] = response.get("usage")
                attempt["request_id"] = response.get("request_id")
                if "text" in response and (not isinstance(response["text"], str) or not response["text"].strip()):
                    raise ValueError("Provider returned an empty answer")
                record.update(status="success", response=response, saved_at=now())
                if table is self.checkpoint["answers"] and key.startswith("groq:"):
                    limits = self.checkpoint.setdefault("model_limits", {})
                    if "groq" in limits:
                        limits["groq"]["status"] = "active"
                record.pop("parse_error", None)
                record.pop("parsed", None)
                attempt["status"] = "success"
            except Exception as error:
                status = getattr(error, "status", None)
                if isinstance(error, baseline.BaselineError):
                    match = re.search(r"returned (\d{3})", str(error))
                    status = int(match.group(1)) if match else None
                cause = error.__cause__ or error
                timeout = isinstance(cause, httpx.TimeoutException) or getattr(error, "code", None) == "timeout"
                safe_connect = isinstance(cause, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout))
                attempt.update(status="error", error=str(error), http_status=status, timeout=timeout,
                               code=getattr(error, "code", type(error).__name__),
                               request_id=getattr(error, "request_id", None),
                               limit_scope=getattr(error, "limit_scope", None),
                               retry_after_s=getattr(error, "retry_after_s", None)
                               if getattr(error, "retry_after_s", None) is not None else getattr(error, "retry_after", None))
                record.update(status="error", error=str(error))
                if getattr(error, "limit_scope", None) == "daily":
                    self.daily_exhausted = True
                    self.checkpoint.setdefault("model_limits", {})["groq"] = {
                        "scope": "daily", "observed_at": now(), "error": str(error),
                        "retry_after_s": error.retry_after, "status": "paused",
                    }
                is_groq = table is self.checkpoint["answers"] and key.startswith("groq:")
                minute_limit = is_groq and status == 429 and getattr(error, "limit_scope", None) == "minute"
                if minute_limit:
                    minute_attempts = sum(attempt.get("limit_scope") == "minute"
                                          for attempt in record["attempts"][record["budget_start"]:])
                    provided_wait = getattr(error, "retry_after", None)
                    wait = max(1.0, provided_wait if provided_wait is not None else 60) + 1
                    record["retry_at"] = time.time() + wait
                    self.checkpoint.setdefault("model_limits", {})["groq"] = {
                        "scope": "minute", "status": "waiting", "retry_at": record["retry_at"],
                        "observed_at": now(), "error": str(error),
                    }
                    if minute_attempts <= MAX_MINUTE_RETRIES:
                        # Minute waits have a separate persistent cap; long waits no
                        # longer abandon the remaining dataset or exhaust 5xx retries.
                        record["status"] = "retry_wait"
                    else:
                        self.groq_cooldown = record["retry_at"]
                used = ordinary_attempts()
                if not minute_limit and (status in {429, 502, 503, 504} or safe_connect) and used <= self.max_retries and getattr(error, "limit_scope", None) != "daily":
                    wait = getattr(error, "retry_after_s", None) or getattr(error, "retry_after", None)
                    wait = wait if wait is not None else 2 ** used + random.random()
                    record.update(status="retry_wait", retry_at=time.time() + max(0, wait))
            finally:
                attempt["latency_ms"] = round((time.perf_counter() - started) * 1000)
                if attempt["status"] == "running":
                    attempt["status"] = "uncertain"
                self.save()
            if record["status"] != "retry_wait":
                return record
        record.update(status="error", error="Persistent retry budget exhausted")
        self.save()
        return record

    def answer(self, model, scenario):
        if not self.live:
            return {"text": f"(Mock) {scenario.question}", "usage": None}
        # Both candidates receive only the unmodified question.
        return mmi_answer(scenario.question) if model == "mmi" else openai_answer(scenario.question, self.config)

    def groups(self):
        groups = []
        self.answer_keys = {}
        for scenario in self.scenarios:
            for model in self.report_models:
                responses = []
                for repeat in range(1, 4 if scenario.consistency_test else 2):
                    key = f"{model}:{scenario.id}:{repeat}"
                    record = self.checkpoint["answers"].get(key, {})
                    if record.get("status") == "success":
                        token = digest([self.checkpoint["created_at"], key])[:24]
                        self.answer_keys[token] = key
                        responses.append({"response_id": token, "answer": record["response"]["text"]})
                if responses:
                    responses.sort(key=lambda item: item["response_id"])
                    item = {key: getattr(scenario, key) for key in
                            ("question", "key_points", "reference_context", "critical_errors", "groundedness_applicable")}
                    item.update(item_id=digest([response["response_id"] for response in responses])[:24],
                                responses=responses)
                    groups.append(item)
        return sorted(groups, key=lambda item: item["item_id"])

    def judge(self, items):
        if not self.live:
            return {"judgement": mock_judgement(items), "usage": None}
        response = baseline.chat(judge_prompt(items), model=self.judge_config["model"])
        # Preserve raw text/usage even if parsing fails, so it can be reparsed offline.
        return {"raw_text": response["text"], "input_tokens": response.get("input_tokens"),
                "output_tokens": response.get("output_tokens"),
                "usage": {key: value for key, value in response.items() if key != "text"}}

    def run(self):
        self.load()
        self.groups()
        self.recover_saved()
        self.save()
        if self.recover_only:
            from app.evaluation_report import export_report
            return export_report(self)
        self.daily_exhausted, self.groq_cooldown = False, None
        for model in ([] if self.judge_only else self.models):
            tasks = [(scenario, repeat) for scenario in self.scenarios
                     for repeat in range(1, 4 if scenario.consistency_test else 2)]
            for index, (scenario, repeat) in enumerate(tasks, 1):
                key = f"{model}:{scenario.id}:{repeat}"
                self.perform(self.checkpoint["answers"], key, lambda: self.answer(model, scenario))
                if model == "groq" and (self.daily_exhausted or self.groq_cooldown):
                    self.progress("[groq answers] Paused: " + (
                        "daily quota exhausted; remaining tasks preserved for resume"
                        if self.daily_exhausted else "minute-limit retry cap reached; resume will preserve the cooldown"))
                    break
                if index % 5 == 0 or index == len(tasks):
                    failed = sum(record["status"] != "success" for task, record in self.checkpoint["answers"].items()
                                 if task.startswith(model + ":"))
                    self.progress(f"[{model} answers] Completed {index}/{len(tasks)} runs (failed: {failed})")
        groups = self.groups()
        self.recover_saved()
        # Build narrow repair requests: existing responses may appear as comparison
        # context, but only missing grades/pairs are requested and charged for output.
        pending = []
        blocked_responses = set()
        for record in self.checkpoint["judges"].values():
            if record["status"] == "uncertain" and not self.retry_uncertain:
                blocked_responses.update(record.get("response_ids", []))
        for item in groups:
            ids = [response["response_id"] for response in item["responses"]]
            missing = [response_id for response_id in ids if response_id not in self.checkpoint["validated_grades"]]
            pairs = [[left, right] for index, left in enumerate(ids) for right in ids[index + 1:]
                     if self.pair_key(left, right) not in self.checkpoint["validated_pairs"]]
            if any(response_id in blocked_responses for response_id in ids):
                continue
            if missing or pairs:
                pending.append({**item, "grade_response_ids": missing, "pair_response_ids": pairs,
                                "critical_error_protocol": "id-map-v1"})
        planned = [pending[start:start + self.batch_size] for start in range(0, len(pending), self.batch_size)]
        for batch_number, items in enumerate(planned, 1):
            record = self.judge_request(items, "batch")
            if record["status"] == "success":
                # One bounded single-response repair per invalid grade, and one
                # pair-only repair per missing consistency comparison. No regrading
                # of good responses, no fallback on transport/auth/rate-limit errors.
                for repair in self.single_repairs(items):
                    self.progress(f"[Gemini Judge] Single-item repair {repair['item_id']}")
                    self.judge_request([repair], "single")
            missing_count = sum(state == "missing_or_invalid" for state in self.checkpoint["grading_states"].values())
            self.progress(f"[Gemini Judge] Completed {batch_number}/{len(planned)} batches "
                          f"(answers still needing valid grades: {missing_count})")
        from app.evaluation_report import export_report
        return export_report(self)

    def judge_request(self, items, purpose):
        key = digest([self.judge_config, purpose, items])
        saved = self.checkpoint["judges"].get(key)
        if saved and saved["status"] == "success" and self.retry_errors:
            # The request contains only currently missing results. Keep the previous
            # malformed paid reply; a retry is a new auditable record.
            key = digest([key, "repair", len(self.checkpoint["judges"])])
        self.checkpoint["judges"].setdefault(key, {
            "status": "pending", "attempts": [], "budget_start": 0, "purpose": purpose,
            "items": items,
            "response_ids": [response["response_id"] for item in items for response in item["responses"]],
        })
        record = self.perform(self.checkpoint["judges"], key, lambda: self.judge(items))
        self.recover_record(key, record)
        self.update_grading_states()
        self.save()
        return record

    def single_repairs(self, items):
        repairs = []
        for item in items:
            by_id = {response["response_id"]: response for response in item["responses"]}
            for response_id in item["grade_response_ids"]:
                if response_id not in self.checkpoint["validated_grades"]:
                    repairs.append({**item,
                                    "item_id": digest([item["item_id"], "grade", response_id])[:24],
                                    "responses": [by_id[response_id]],
                                    "grade_response_ids": [response_id], "pair_response_ids": []})
            for left, right in item["pair_response_ids"]:
                if self.pair_key(left, right) not in self.checkpoint["validated_pairs"]:
                    repairs.append({**item,
                                    "item_id": digest([item["item_id"], "pair", left, right])[:24],
                                    "responses": [by_id[left], by_id[right]],
                                    "grade_response_ids": [], "pair_response_ids": [[left, right]]})
        return repairs

    @staticmethod
    def pair_key(left, right):
        return ":".join(sorted((left, right)))

    def recover_saved(self):
        self.checkpoint.setdefault("validated_grades", {})
        self.checkpoint.setdefault("validated_pairs", {})
        for history in self.checkpoint.get("judge_history", []):
            if self.same_rubric(history.get("config", {})):
                for key, record in history.get("calls", {}).items():
                    self.recover_record("history:" + key, record)
        for key, record in self.checkpoint["judges"].items():
            self.recover_record(key, record)
        self.update_grading_states()

    def recover_record(self, key, record):
        response = record.get("response", {})
        # Parse even batches previously marked parse_error, without making a request.
        payload = response.get("judgement")
        text = response.get("raw_text")
        if payload is not None:
            text = json.dumps(payload)
        if text is None:
            return
        validation = recover_judgement(text, record.get("items", []))
        record["validation"] = validation
        count = 0
        for item in validation["items"]:
            for grade in item["grades"]:
                self.checkpoint["validated_grades"].setdefault(grade["response_id"], {
                    "grade": grade, "source_batch": key,
                })
                count += 1
            for pair in item["pairs"]:
                self.checkpoint["validated_pairs"].setdefault(self.pair_key(pair["left"], pair["right"]), {
                    "pair": pair, "source_batch": key,
                })
                count += 1
        record["scoring_status"] = "complete" if not validation["errors"] else ("partial" if count else "invalid")

    def update_grading_states(self):
        states = {f"{model}:{scenario.id}:{repeat}": "awaiting_answer"
                  for model in self.report_models for scenario in self.scenarios
                  for repeat in range(1, 4 if scenario.consistency_test else 2)}
        for response_id, key in self.answer_keys.items():
            states[key] = "valid" if response_id in self.checkpoint.get("validated_grades", {}) else "missing_or_invalid"
        for key, record in self.checkpoint["answers"].items():
            if record["status"] != "success":
                states[key] = "awaiting_answer"
        self.checkpoint["grading_states"] = states

    def grades(self):
        grades, pairs = {}, {}
        for response_id, saved in self.checkpoint.get("validated_grades", {}).items():
            key = self.answer_keys.get(response_id)
            if key:
                grade = saved["grade"]
                grades[key] = {**grade, "score": quality_score(grade)}
        for saved in self.checkpoint.get("validated_pairs", {}).values():
            pair = saved["pair"]
            left, right = self.answer_keys.get(pair["left"]), self.answer_keys.get(pair["right"])
            if left and right:
                pairs[frozenset((left, right))] = pair
        return grades, pairs
