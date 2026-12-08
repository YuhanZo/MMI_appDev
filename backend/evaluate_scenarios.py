"""Run the Scenario Test dataset without the frontend.

Mock mode is the unconditional default, even when backend/.env is configured for
live providers.  Real requests require the explicit ``--live`` flag.
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from importlib.util import find_spec
from pathlib import Path

from app.config import BACKEND_DIR, settings
from app.scenario_evaluation import EvaluationRunError
from app.evaluation_comparison import ComparisonRunner
from app.evaluation_protocol import EvaluationSettings, load_dataset


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Run a Scenario Test dataset and export its results.")
    destination = result.add_mutually_exclusive_group()
    destination.add_argument("--output-dir", type=Path, help="new run directory")
    destination.add_argument(
        "--resume",
        type=Path,
        metavar="RUN_DIR",
        help="resume a run directory (or its checkpoint.json)",
    )
    result.add_argument(
        "--dataset",
        type=Path,
        default=BACKEND_DIR / "data" / "evaluation_scenarios_v2.json",
        help="v2 dataset (default: backend/data/evaluation_scenarios_v2.json)",
    )
    result.add_argument(
        "--live",
        action="store_true",
        help="allow real Aivana, Groq and Gemini requests; omitted means forced Mock mode",
    )
    result.add_argument(
        "--judge-batch-size",
        type=int,
        default=4,
        help="scenario/model groups per Judge call; repeats stay together (default: 4)",
    )
    result.add_argument(
        "--retry-errors",
        action="store_true",
        help="retry saved answer or Judge errors; successes are always reused",
    )
    result.add_argument("--models", nargs="+", choices=("mmi", "groq"), default=["mmi", "groq"],
                        help="models to execute/resume; default: both")
    result.add_argument("--max-retries", type=int, default=2, help="safe transient retries per task (0-5; default 2)")
    result.add_argument("--retry-uncertain", action="store_true",
                        help="explicitly resend interrupted in-flight calls (may consume credits twice)")
    result.add_argument("--reuse-answers", type=Path, metavar="CHECKPOINT_OR_DIR",
                        help="import answers with identical v2 configuration into a NEW run; always rejudge")
    result.add_argument("--limit", type=int, help="optional first N scenarios for a small Mock/manual smoke run")
    result.add_argument("--recover-only", action="store_true",
                        help="recover saved Judge replies and export locally; never call any provider")
    result.add_argument("--judge-only", action="store_true",
                        help="recover valid scores and judge only missing grades/pairs; never generate candidate answers")
    result.add_argument("--export-only", action="store_true",
                        help="read checkpoint without changing it and export final delivery report; never call any API")
    return result


def main(argv: list[str] | None = None) -> int:
    command = parser()
    args = command.parse_args(argv)
    if find_spec("openpyxl") is None:
        command.error("Install the report dependency: python -m pip install -r requirements-evaluation.txt")
    if args.export_only:
        if not args.resume or args.reuse_answers or args.judge_only or args.retry_errors or args.retry_uncertain or args.limit:
            command.error("--export-only requires --resume and cannot generate/retry/limit evaluation data")
        try:
            from app.evaluation_report import export_checkpoint_delivery
            result = export_checkpoint_delivery(args.resume, load_dataset(args.dataset))
        except (EvaluationRunError, OSError, ValueError, KeyError) as error:
            print(f"Report export failed: {error}", file=sys.stderr)
            return 2
        print(f"Final report exported from saved data; no API requests. "
              f"Common valid scenarios: {result['common_valid_scenarios']}/{result['planned_scenarios_per_model']}")
        print(f"Results: {result['report_directory']}")
        return 0
    if args.limit is not None and args.limit < 1:
        command.error("--limit must be positive")
    if args.resume and args.reuse_answers:
        command.error("--reuse-answers starts a new run; it cannot be combined with --resume")
    if args.judge_only and args.recover_only:
        command.error("Choose --judge-only (Gemini allowed) or --recover-only (no requests)")
    if args.judge_only and not (args.resume or args.reuse_answers):
        command.error("--judge-only requires --resume or --reuse-answers")
    execution_mode = "live" if args.live else "mock"

    if args.live and not args.recover_only:
        if settings.baseline_mode != "live" or (not args.judge_only and settings.aivana_mode != "live"):
            command.error("--live requires BASELINE_MODE=live and, unless --judge-only, AIVANA_MODE=live")
    else:
        # The safety boundary: a normal invocation can never inherit live modes from .env.
        settings.aivana_mode = "mock"
        settings.baseline_mode = "mock"

    resume = args.resume is not None
    if resume:
        output_dir = args.resume.parent if args.resume.suffix == ".json" else args.resume
    else:
        output_dir = args.output_dir or _default_output_dir(execution_mode)

    try:
        scenarios_list = load_dataset(args.dataset)
        if args.dataset.resolve() == (BACKEND_DIR / "data" / "evaluation_scenarios_v2.json").resolve():
            if len(scenarios_list) != 200 or sum(s.consistency_test for s in scenarios_list) != 20:
                raise EvaluationRunError("The default v2 dataset must have 200 scenarios and 20 consistency cases")
        if args.limit:
            scenarios_list = scenarios_list[:args.limit]
        runner = ComparisonRunner(
            output_dir=output_dir,
            live=args.live,
            config=EvaluationSettings(),
            batch_size=args.judge_batch_size,
            scenarios=scenarios_list,
            models=list(dict.fromkeys(args.models)),
            resume=resume,
            retry_errors=args.retry_errors,
            retry_uncertain=args.retry_uncertain,
            max_retries=args.max_retries,
            reuse_answers=args.reuse_answers,
            recover_only=args.recover_only,
            judge_only=args.judge_only,
        )
        result = runner.run()
    except KeyboardInterrupt:
        print(f"Interrupted. Resume from: {output_dir}", file=sys.stderr)
        return 130
    except (EvaluationRunError, OSError, ValueError) as error:
        print(f"Evaluation did not run: {error}", file=sys.stderr)
        return 2

    print(f"Scenario evaluation {result['evaluation_status']} ({execution_mode}). "
          f"Common valid primary scenarios: {result['common_valid_scenarios']}/{len(scenarios_list)}")
    for model in result["model_comparison"]:
        print(f"{model['model']}: answers {model['succeeded']}/{model['runs']}; "
              f"scored {model['scored']}/{model['runs']}; paired mean score {model['average_score']}")
    print(f"Results: {result['report_directory']}")
    return 0


def _default_output_dir(execution_mode: str) -> Path:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    return BACKEND_DIR / "evaluation_runs" / f"{execution_mode}-{timestamp}"


if __name__ == "__main__":
    raise SystemExit(main())

