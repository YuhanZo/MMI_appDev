"""Standalone, resumable evaluation runner for the Scenario Test dataset.

The runner deliberately delegates answering and grading to ``app.scenarios`` so
the CLI and the web app use the same prompts, scoring weights, validation and
provider error handling.  Its responsibilities are orchestration, checkpoints
and exports only.
"""

from __future__ import annotations

import csv
import hashlib
import json
from collections.abc import Callable, Sequence
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from pydantic import ValidationError

from app import scenarios as scenario_app
from app.schemas import ModelReply, Scenario, ScenarioAnswer, ScenarioJudgement, ScenarioVerdict

ExecutionMode = Literal["mock", "live"]
AnswerFunction = Callable[[Scenario], ModelReply]
JudgeFunction = Callable[[list[ScenarioAnswer]], ScenarioJudgement]
ProgressFunction = Callable[[str], None]

CHECKPOINT_SCHEMA_VERSION = 1
CHECKPOINT_NAME = "checkpoint.json"
CSV_FIELDS = [
    "scenario_id",
    "number",
    "type",
    "title",
    "question",
    "key_points",
    "answer",
    "model",
    "mock",
    "latency_ms",
    "input_tokens",
    "output_tokens",
    "credits",
    "cost_unit",
    "request_id",
    "api_error",
    "correctness",
    "helpfulness",
    "honesty",
    "speed",
    "score",
    "key_points_met",
    "verdict",
    "comment",
    "judge_model",
    "judge_mock",
    "judge_error",
]


class EvaluationRunError(RuntimeError):
    """The checkpoint or requested run cannot be used safely."""


class DatasetMismatchError(EvaluationRunError):
    """A checkpoint belongs to a different version of the scenario dataset."""


class RunModeMismatchError(EvaluationRunError):
    """Mock and live artifacts would otherwise be mixed."""


class DatasetValidationError(EvaluationRunError):
    """An external scenario dataset is missing required, usable content."""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def compute_dataset_version(scenarios_list: Sequence[Scenario]) -> str:
    """A content hash changes if a question, key point, id or ordering changes."""
    payload = [scenario.model_dump(mode="json") for scenario in scenarios_list]
    canonical = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return f"sha256:{hashlib.sha256(canonical.encode('utf-8')).hexdigest()}"


def load_scenario_dataset(path: str | Path) -> list[Scenario]:
    """Load and validate an external JSON scenario dataset."""
    dataset_path = Path(path)
    try:
        raw = json.loads(dataset_path.read_text(encoding="utf-8"))
    except OSError as error:
        raise DatasetValidationError(f"Could not read dataset {dataset_path}: {error}") from error
    except json.JSONDecodeError as error:
        raise DatasetValidationError(
            f"Dataset {dataset_path} is not valid JSON: line {error.lineno}, column {error.colno}"
        ) from error

    if isinstance(raw, dict):
        raw = raw.get("scenarios")
    if not isinstance(raw, list):
        raise DatasetValidationError(
            "Dataset must be a JSON array (or an object containing a 'scenarios' array)"
        )

    scenarios_list = []
    for index, item in enumerate(raw, start=1):
        try:
            scenarios_list.append(Scenario.model_validate(item))
        except ValidationError as error:
            raise DatasetValidationError(f"Dataset item {index} is invalid: {error}") from error
    _validate_scenario_dataset(scenarios_list)
    return scenarios_list


def _validate_scenario_dataset(scenarios_list: Sequence[Scenario]) -> None:
    if not scenarios_list:
        raise DatasetValidationError("Dataset must contain at least one scenario")

    for index, scenario in enumerate(scenarios_list, start=1):
        for field_name in ("id", "type", "title", "question"):
            if not getattr(scenario, field_name).strip():
                raise DatasetValidationError(f"Dataset item {index} has a blank {field_name}")
        if not scenario.key_points:
            raise DatasetValidationError(f"Dataset item {index} must include key_points")
        if any(not point.strip() for point in scenario.key_points):
            raise DatasetValidationError(f"Dataset item {index} has a blank key_points entry")

    ids = [scenario.id for scenario in scenarios_list]
    numbers = [scenario.number for scenario in scenarios_list]
    if len(ids) != len(set(ids)):
        raise DatasetValidationError("Scenario ids must be unique")
    if len(numbers) != len(set(numbers)):
        raise DatasetValidationError("Scenario numbers must be unique")
    if numbers != list(range(1, len(scenarios_list) + 1)):
        raise DatasetValidationError("Scenario numbers must be consecutive and ordered from 1")


@contextmanager
def _use_scenario_lookup(scenarios_list: Sequence[Scenario]):
    """Let the existing Judge resolve an external dataset for this standalone call."""
    original = scenario_app.BY_ID
    scenario_app.BY_ID = {scenario.id: scenario for scenario in scenarios_list}
    try:
        yield
    finally:
        scenario_app.BY_ID = original


class EvaluationRunner:
    def __init__(
        self,
        *,
        output_dir: str | Path,
        execution_mode: ExecutionMode,
        judge_batch_size: int = 8,
        scenarios_list: Sequence[Scenario] = scenario_app.SCENARIOS,
        resume: bool = False,
        retry_errors: bool = False,
        answer_fn: AnswerFunction = scenario_app.answer,
        judge_fn: JudgeFunction = scenario_app.judge,
        progress_fn: ProgressFunction | None = None,
        progress_interval: int = 5,
    ) -> None:
        if judge_batch_size < 1:
            raise ValueError("judge_batch_size must be at least 1")
        if progress_interval < 1:
            raise ValueError("progress_interval must be at least 1")
        self.output_dir = Path(output_dir)
        self.execution_mode = execution_mode
        self.judge_batch_size = judge_batch_size
        self.scenarios = list(scenarios_list)
        self.resume = resume
        self.retry_errors = retry_errors
        self.answer_fn = answer_fn
        self.judge_fn = judge_fn
        self.progress_fn = progress_fn
        self.progress_interval = progress_interval
        self.checkpoint_path = self.output_dir / CHECKPOINT_NAME
        self._validate_dataset()
        self.dataset_version = compute_dataset_version(self.scenarios)

    def run(self) -> dict[str, Any]:
        self.output_dir.mkdir(parents=True, exist_ok=True)
        checkpoint = self._load_or_create_checkpoint()
        self._answer_scenarios(checkpoint)
        self._judge_answers(checkpoint)
        checkpoint["completed_at"] = utc_now()
        self._save_checkpoint(checkpoint)
        result = self._build_result(checkpoint)
        self._write_exports(result)
        return result

    def _validate_dataset(self) -> None:
        _validate_scenario_dataset(self.scenarios)

    def _load_or_create_checkpoint(self) -> dict[str, Any]:
        if self.checkpoint_path.exists():
            if not self.resume:
                raise EvaluationRunError(
                    f"{self.checkpoint_path} already exists; use --resume or choose a new output directory"
                )
            checkpoint = json.loads(self.checkpoint_path.read_text(encoding="utf-8"))
            self._validate_checkpoint(checkpoint)
            return checkpoint
        if self.resume:
            raise EvaluationRunError(f"No checkpoint found at {self.checkpoint_path}")
        checkpoint: dict[str, Any] = {
            "schema_version": CHECKPOINT_SCHEMA_VERSION,
            "dataset_version": self.dataset_version,
            "execution_mode": self.execution_mode,
            "judge_batch_size": self.judge_batch_size,
            "created_at": utc_now(),
            "updated_at": utc_now(),
            "completed_at": None,
            "answer_attempts": 0,
            "judge_attempts": 0,
            "answers": {},
            "judge_batches": {},
        }
        self._save_checkpoint(checkpoint)
        return checkpoint

    def _validate_checkpoint(self, checkpoint: dict[str, Any]) -> None:
        if checkpoint.get("schema_version") != CHECKPOINT_SCHEMA_VERSION:
            raise EvaluationRunError("Checkpoint schema version is not supported")
        if checkpoint.get("dataset_version") != self.dataset_version:
            raise DatasetMismatchError(
                "Checkpoint dataset version does not match the current scenarios; start a new run directory"
            )
        saved_mode = checkpoint.get("execution_mode")
        if saved_mode != self.execution_mode:
            raise RunModeMismatchError(
                f"Checkpoint is a {saved_mode} run and cannot be resumed as {self.execution_mode}"
            )
        if checkpoint.get("judge_batch_size") != self.judge_batch_size:
            raise EvaluationRunError(
                "Checkpoint judge batch size does not match; resume with the original --judge-batch-size"
            )

    def _answer_scenarios(self, checkpoint: dict[str, Any]) -> None:
        answers = checkpoint["answers"]
        total = len(self.scenarios)
        existing = sum(scenario.id in answers for scenario in self.scenarios)
        if existing:
            failed = sum(
                not answers[scenario.id]["reply"].get("text")
                for scenario in self.scenarios
                if scenario.id in answers
            )
            self._emit(f"[Aivana] Resuming at {existing}/{total} scenarios (failed: {failed})")
        else:
            self._emit(f"[Aivana] Starting 0/{total} scenarios (failed: 0)")
        for scenario in self.scenarios:
            saved = answers.get(scenario.id)
            if saved and not (self.retry_errors and saved["reply"].get("text") is None):
                continue
            checkpoint["answer_attempts"] += 1
            self._save_checkpoint(checkpoint)
            try:
                reply = self.answer_fn(scenario)
            except Exception as error:  # provider clients normally return ModelReply errors
                reply = ModelReply(
                    system="aivana",
                    model="aivana-mmi",
                    mock=self.execution_mode == "mock",
                    text=None,
                    latency_ms=0,
                    cost=None,
                    cost_unit="credits",
                    input_tokens=None,
                    output_tokens=None,
                    error=f"{type(error).__name__}: {error}",
                )
            self._validate_mock_flag(reply.mock, "Aivana answer")
            answers[scenario.id] = {"saved_at": utc_now(), "reply": reply.model_dump(mode="json")}
            self._save_checkpoint(checkpoint)
            completed = sum(item.id in answers for item in self.scenarios)
            if completed % self.progress_interval == 0 or completed == total:
                failed = sum(
                    not answers[item.id]["reply"].get("text")
                    for item in self.scenarios
                    if item.id in answers
                )
                self._emit(f"[Aivana] Completed {completed}/{total} scenarios (failed: {failed})")

    def _judge_answers(self, checkpoint: dict[str, Any]) -> None:
        successful_batches = [
            batch for batch in checkpoint["judge_batches"].values() if batch.get("status") == "success"
        ]
        already_judged = {scenario_id for batch in successful_batches for scenario_id in batch["scenario_ids"]}
        blocked = {
            scenario_id
            for batch in checkpoint["judge_batches"].values()
            if batch.get("status") == "error" and not self.retry_errors
            for scenario_id in batch["scenario_ids"]
        }
        answer_failures = {
            scenario.id
            for scenario in self.scenarios
            if scenario.id in checkpoint["answers"]
            and not checkpoint["answers"][scenario.id]["reply"].get("text")
        }
        total = len(self.scenarios)
        initially_processed = len(already_judged | blocked | answer_failures)
        if initially_processed:
            self._emit(
                f"[Gemini Judge] Resuming at {initially_processed}/{total} scenarios "
                f"(failed: {len(blocked | answer_failures)})"
            )
        else:
            self._emit(f"[Gemini Judge] Starting 0/{total} scenarios (failed: 0)")
        pending = []
        for scenario in self.scenarios:
            saved = checkpoint["answers"].get(scenario.id)
            if not saved or not saved["reply"].get("text"):
                continue
            if scenario.id in already_judged or scenario.id in blocked:
                continue
            reply = saved["reply"]
            pending.append(
                ScenarioAnswer(
                    scenario_id=scenario.id,
                    text=reply["text"],
                    latency_ms=reply["latency_ms"],
                )
            )

        for start in range(0, len(pending), self.judge_batch_size):
            batch_answers = pending[start : start + self.judge_batch_size]
            ids = [answer.scenario_id for answer in batch_answers]
            batch_id = hashlib.sha256("\n".join(ids).encode("utf-8")).hexdigest()[:16]
            checkpoint["judge_attempts"] += 1
            self._save_checkpoint(checkpoint)
            try:
                with _use_scenario_lookup(self.scenarios):
                    judgement = self.judge_fn(batch_answers)
                self._validate_mock_flag(judgement.mock, "judge result")
                checkpoint["judge_batches"][batch_id] = {
                    "status": "success",
                    "scenario_ids": ids,
                    "saved_at": utc_now(),
                    "judgement": judgement.model_dump(mode="json"),
                    "error": None,
                }
            except RunModeMismatchError:
                raise
            except Exception as error:
                checkpoint["judge_batches"][batch_id] = {
                    "status": "error",
                    "scenario_ids": ids,
                    "saved_at": utc_now(),
                    "judgement": None,
                    "error": f"{type(error).__name__}: {error}",
                }
            self._save_checkpoint(checkpoint)
            completed_ids = set(answer_failures)
            failed_ids = set(answer_failures)
            for saved_batch in checkpoint["judge_batches"].values():
                completed_ids.update(saved_batch["scenario_ids"])
                if saved_batch.get("status") == "error":
                    failed_ids.update(saved_batch["scenario_ids"])
            self._emit(
                f"[Gemini Judge] Completed {len(completed_ids)}/{total} scenarios "
                f"(failed: {len(failed_ids)})"
            )

    def _emit(self, message: str) -> None:
        if self.progress_fn is not None:
            self.progress_fn(message)

    def _validate_mock_flag(self, mock: bool, label: str) -> None:
        expected = self.execution_mode == "mock"
        if mock != expected:
            raise RunModeMismatchError(
                f"{label} reported mock={mock}, but this is a {self.execution_mode} run"
            )

    def _save_checkpoint(self, checkpoint: dict[str, Any]) -> None:
        checkpoint["updated_at"] = utc_now()
        self.output_dir.mkdir(parents=True, exist_ok=True)
        temporary = self.checkpoint_path.with_suffix(".json.tmp")
        temporary.write_text(_json(checkpoint), encoding="utf-8")
        temporary.replace(self.checkpoint_path)

    def _build_result(self, checkpoint: dict[str, Any]) -> dict[str, Any]:
        verdicts: dict[str, tuple[dict[str, Any], dict[str, Any]]] = {}
        judge_errors: dict[str, str] = {}
        judge_summaries = []
        judge_latency = 0
        for batch in checkpoint["judge_batches"].values():
            if batch["status"] == "success":
                judgement = batch["judgement"]
                judge_latency += judgement["latency_ms"]
                judge_summaries.append(
                    {
                        "scenario_ids": batch["scenario_ids"],
                        "model": judgement["model"],
                        "mock": judgement["mock"],
                        "summary": judgement["summary"],
                    }
                )
                for verdict in judgement["results"]:
                    verdicts[verdict["scenario_id"]] = (verdict, judgement)
            else:
                for scenario_id in batch["scenario_ids"]:
                    if scenario_id not in verdicts:
                        judge_errors[scenario_id] = batch["error"]

        rows = []
        for scenario in self.scenarios:
            saved = checkpoint["answers"].get(scenario.id)
            reply = saved["reply"] if saved else {}
            verdict_pair = verdicts.get(scenario.id)
            verdict, judgement = verdict_pair if verdict_pair else ({}, {})
            rows.append(
                {
                    "scenario_id": scenario.id,
                    "number": scenario.number,
                    "type": scenario.type,
                    "title": scenario.title,
                    "question": scenario.question,
                    "key_points": scenario.key_points,
                    "answer": reply.get("text"),
                    "model": reply.get("model"),
                    "mock": reply.get("mock"),
                    "latency_ms": reply.get("latency_ms"),
                    "input_tokens": reply.get("input_tokens"),
                    "output_tokens": reply.get("output_tokens"),
                    "credits": reply.get("cost"),
                    "cost_unit": reply.get("cost_unit"),
                    "request_id": reply.get("request_id"),
                    "api_error": reply.get("error"),
                    "correctness": verdict.get("correctness"),
                    "helpfulness": verdict.get("helpfulness"),
                    "honesty": verdict.get("honesty"),
                    "speed": verdict.get("speed"),
                    "score": verdict.get("score"),
                    "key_points_met": verdict.get("key_points_met"),
                    "verdict": verdict.get("verdict"),
                    "comment": verdict.get("comment"),
                    "judge_model": judgement.get("model"),
                    "judge_mock": judgement.get("mock"),
                    "judge_error": judge_errors.get(scenario.id),
                }
            )

        scored = [row for row in rows if row["score"] is not None]
        replies = [row for row in rows if row["model"] is not None]
        mode_is_live = self.execution_mode == "live"
        statistics = {
            "scenarios": len(rows),
            "answers_succeeded": sum(row["answer"] is not None for row in rows),
            "answers_failed": sum(row["api_error"] is not None for row in rows),
            "judged": len(scored),
            "pass": sum(row["verdict"] == "pass" for row in scored),
            "partial": sum(row["verdict"] == "partial" for row in scored),
            "fail": sum(row["verdict"] == "fail" for row in scored),
            "overall_score": round(sum(row["score"] for row in scored) / len(scored)) if scored else None,
            "aivana_api_calls": checkpoint["answer_attempts"] if mode_is_live else 0,
            "judge_api_calls": checkpoint["judge_attempts"] if mode_is_live else 0,
            "aivana_latency_ms": sum(row["latency_ms"] or 0 for row in replies),
            "judge_latency_ms": judge_latency,
            "input_tokens": sum(row["input_tokens"] or 0 for row in replies),
            "output_tokens": sum(row["output_tokens"] or 0 for row in replies),
            "credits": sum(row["credits"] or 0 for row in replies),
        }
        return {
            "run": {
                "schema_version": CHECKPOINT_SCHEMA_VERSION,
                "dataset_version": self.dataset_version,
                "execution_mode": self.execution_mode,
                "judge_batch_size": self.judge_batch_size,
                "created_at": checkpoint["created_at"],
                "completed_at": checkpoint["completed_at"],
                "answer_attempts": checkpoint["answer_attempts"],
                "judge_attempts": checkpoint["judge_attempts"],
            },
            "statistics": statistics,
            "judge_summaries": judge_summaries,
            "scenarios": rows,
        }

    def _write_exports(self, result: dict[str, Any]) -> None:
        (self.output_dir / "results.json").write_text(_json(result), encoding="utf-8")
        with (self.output_dir / "results.csv").open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=CSV_FIELDS)
            writer.writeheader()
            for item in result["scenarios"]:
                row = dict(item)
                row["key_points"] = json.dumps(row["key_points"], ensure_ascii=False)
                row["key_points_met"] = (
                    "" if row["key_points_met"] is None else json.dumps(row["key_points_met"])
                )
                writer.writerow(row)
        (self.output_dir / "summary.md").write_text(_summary_markdown(result), encoding="utf-8")


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def _summary_markdown(result: dict[str, Any]) -> str:
    run = result["run"]
    stats = result["statistics"]
    score = "N/A" if stats["overall_score"] is None else f"{stats['overall_score']}/100"
    errors = [item for item in result["scenarios"] if item["api_error"] or item["judge_error"]]
    lines = [
        "# Scenario Evaluation Summary",
        "",
        f"- Mode: **{run['execution_mode']}**",
        f"- Dataset version: `{run['dataset_version']}`",
        f"- Judge batch size: {run['judge_batch_size']}",
        f"- Overall score: **{score}**",
        f"- Answered: {stats['answers_succeeded']}/{stats['scenarios']}",
        f"- Judged: {stats['judged']}/{stats['scenarios']}",
        f"- Verdicts: {stats['pass']} pass, {stats['partial']} partial, {stats['fail']} fail",
        f"- Aivana API calls: {stats['aivana_api_calls']}",
        f"- Judge API calls: {stats['judge_api_calls']}",
        f"- Aivana latency: {stats['aivana_latency_ms']} ms",
        f"- Judge latency: {stats['judge_latency_ms']} ms",
        f"- Tokens: {stats['input_tokens']} input, {stats['output_tokens']} output",
        f"- Credits: {stats['credits']}",
        "",
        "## Judge summaries",
        "",
    ]
    if result["judge_summaries"]:
        lines.extend(f"- {item['summary']}" for item in result["judge_summaries"])
    else:
        lines.append("- No successful judge batch.")
    lines.extend(["", "## Errors", ""])
    if errors:
        for item in errors:
            lines.append(f"- `{item['scenario_id']}`: {item['api_error'] or item['judge_error']}")
    else:
        lines.append("- None")
    return "\n".join(lines) + "\n"

