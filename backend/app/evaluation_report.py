"""CSV/JSON/Excel exports and descriptive metrics for the independent runner."""

from __future__ import annotations

import csv
import json
import math
from collections import Counter
from datetime import datetime, timezone
from statistics import mean, median, pstdev

from app.evaluation_protocol import RUBRIC_VERSION, WEIGHTS, critical_error_specs


def average(values):
    values = [value for value in values if value is not None]
    return round(mean(values), 4) if values else None


def total(values):
    values = [value for value in values if value is not None]
    return sum(values) if values else None


def percentile(values, fraction):
    if not values:
        return None
    ordered = sorted(values)
    # Nearest rank; documented in Overview.
    return ordered[max(0, math.ceil(len(ordered) * fraction) - 1)]


def rate(numerator, denominator):
    return round(numerator / denominator, 4) if denominator else None


def rows_for(runner, grades):
    rows = []
    judge_errors = {}
    for record in runner.checkpoint["judges"].values():
        error = record.get("parse_error") or record.get("error")
        if error:
            for response_id in record.get("response_ids", []):
                judge_errors[runner.answer_keys.get(response_id)] = error
        for error in record.get("validation", {}).get("errors", []):
            response_id = error.get("response_id")
            if response_id:
                judge_errors[runner.answer_keys.get(response_id)] = error["error"]
    for model in runner.report_models:
        for scenario in runner.scenarios:
            for repeat in range(1, 4 if scenario.consistency_test else 2):
                key = f"{model}:{scenario.id}:{repeat}"
                record = runner.checkpoint["answers"].get(key, {})
                response = record.get("response", {})
                grade = grades.get(key, {})
                error_definitions = critical_error_specs({"question": scenario.question,
                                                          "critical_errors": scenario.critical_errors})
                attempts = record.get("attempts", [])
                tokens_in, tokens_out = response.get("input_tokens"), response.get("output_tokens")
                tokens_total = response.get("total_tokens")
                if tokens_total is None and tokens_in is not None and tokens_out is not None:
                    tokens_total = tokens_in + tokens_out
                rows.append({
                    "model": model, "model_version": runner.answer_config["models"][model]["model"],
                    "actual_model": response.get("actual_model"), "mode": runner.answer_config["mode"],
                    "dataset_version": runner.answer_config["dataset_version"], "rubric_version": RUBRIC_VERSION,
                    "scenario_id": scenario.id, "number": scenario.number, "category": scenario.type,
                    "difficulty": scenario.difficulty, "title": scenario.title, "round": repeat,
                    "consistency_test": scenario.consistency_test, "question": scenario.question,
                    "key_points": scenario.key_points, "reference_context": scenario.reference_context,
                    "critical_errors": scenario.critical_errors,
                    "critical_error_definitions": error_definitions,
                    "critical_error_checks_by_id": ({entry["id"]: value for entry, value in
                                                     zip(error_definitions, grade["critical_errors_met"], strict=True)}
                                                    if grade else None),
                    "groundedness_applicable": scenario.groundedness_applicable,
                    "answer": response.get("text"), "status": record.get("status", "pending"),
                    **{name: grade.get(name) for name in
                       ("correctness", "helpfulness", "honesty", "groundedness", "score", "verdict",
                        "key_points_met", "critical_errors_met", "serious_error", "core_conclusion", "comment")},
                    "latency_ms": total(attempt.get("latency_ms") for attempt in attempts) if runner.live else None,
                    "response_latency_ms": attempts[-1].get("latency_ms") if attempts and runner.live else None,
                    "latency_definition": "sum of HTTP attempts; excludes backoff",
                    "input_tokens": tokens_in, "output_tokens": tokens_out, "total_tokens": tokens_total,
                    "credits": response.get("credits"), "actual_cost": response.get("actual_cost"),
                    "cost_unit": response.get("cost_unit"), "usage": response.get("usage"),
                    "telemetry": response.get("telemetry"), "request_id": response.get("request_id"),
                    "attempt_count": len(attempts), "retry_count": max(0, len(attempts) - 1),
                    "timeout_count": sum(bool(attempt.get("timeout")) for attempt in attempts),
                    "error": record.get("error"),
                    "judge_status": "valid" if grade else runner.checkpoint.get("grading_states", {}).get(key, "awaiting_answer"),
                    "judge_error": None if grade else judge_errors.get(key),
                })
    return rows


def metrics(rows):
    scored = [row for row in rows if row["score"] is not None]
    succeeded = [row for row in rows if row["status"] == "success"]
    latency = [row["latency_ms"] for row in succeeded if row["latency_ms"] is not None]
    attempts = sum(row["attempt_count"] for row in rows)
    costs = {}
    for row in rows:
        if row["actual_cost"] is not None:
            costs.setdefault(row["cost_unit"], []).append(row["actual_cost"])
    return {
        "runs": len(rows), "scored": len(scored), "succeeded": len(succeeded),
        "answer_coverage": rate(len(succeeded), len(rows)),
        "scoring_coverage": rate(len(scored), len(rows)),
        "scoring_coverage_of_answers": rate(len(scored), len(succeeded)),
        "pending": sum(row["status"] in {"pending", "retry_wait"} for row in rows),
        "failed": sum(row["status"] == "error" for row in rows),
        "uncertain": sum(row["status"] in {"running", "uncertain"} for row in rows),
        "success_rate": rate(len(succeeded), len(rows)),
        "failure_rate": rate(sum(row["status"] == "error" for row in rows), len(rows)),
        "timeout_run_rate": rate(sum(row["timeout_count"] > 0 for row in rows), len(rows)),
        "timeout_attempt_rate": rate(sum(row["timeout_count"] for row in rows), attempts),
        "http_attempts": attempts if rows and rows[0]["mode"] == "live" else 0,
        "retries": sum(row["retry_count"] for row in rows),
        **{dimension + "_mean": average(row[dimension] for row in scored) for dimension in WEIGHTS},
        "average_score": average(row["score"] for row in scored),
        "pass": sum(row["verdict"] == "pass" for row in scored),
        "partial": sum(row["verdict"] == "partial" for row in scored),
        "fail": sum(row["verdict"] == "fail" for row in scored),
        "pass_rate_scored": rate(sum(row["verdict"] == "pass" for row in scored), len(scored)),
        "pass_rate_all": rate(sum(row["verdict"] == "pass" for row in scored), len(rows)) if len(scored) == len(rows) else None,
        "latency_mean_ms": average(latency), "latency_median_ms": median(latency) if latency else None,
        "latency_p95_ms": percentile(latency, .95),
        "latency_min_ms": min(latency) if latency else None, "latency_max_ms": max(latency) if latency else None,
        **{field: total(row[field] for row in rows)
           for field in ("input_tokens", "output_tokens", "total_tokens", "credits")},
        "token_coverage": sum(row["total_tokens"] is not None for row in rows),
        "credits_coverage": sum(row["credits"] is not None for row in rows),
        "actual_cost_by_unit": {unit: sum(values) for unit, values in costs.items()} or None,
        "actual_cost_coverage": sum(row["actual_cost"] is not None for row in rows),
    }


def consistency_rows(runner, rows, pairs):
    output = []
    for model in runner.report_models:
        for scenario in runner.scenarios:
            if not scenario.consistency_test:
                continue
            repeated = [row for row in rows if row["model"] == model and row["scenario_id"] == scenario.id]
            comparisons = [pairs.get(frozenset((f"{model}:{scenario.id}:{a}", f"{model}:{scenario.id}:{b}")))
                           for a, b in ((1, 2), (1, 3), (2, 3))]
            complete = len(repeated) == 3 and all(row["score"] is not None for row in repeated)
            valid_pairs = complete and all(pair is not None for pair in comparisons)
            output.append({
                "model": model, "scenario_id": scenario.id, "category": scenario.type,
                "difficulty": scenario.difficulty, "rounds_scored": sum(row["score"] is not None for row in repeated),
                "rounds_answered": sum(row["status"] == "success" for row in repeated),
                "expected_rounds": 3,
                "answer_coverage": sum(row["status"] == "success" for row in repeated) / 3,
                "scoring_coverage": sum(row["score"] is not None for row in repeated) / 3,
                "pairs_valid": sum(pair is not None for pair in comparisons),
                "complete": complete and valid_pairs,
                "score_stddev_population": pstdev(row["score"] for row in repeated) if valid_pairs else None,
                "verdict_agreement": max(Counter(row["verdict"] for row in repeated).values()) / 3 if valid_pairs else None,
                "all_verdicts_agree": len({row["verdict"] for row in repeated}) == 1 if valid_pairs else None,
                "core_conclusion_agreement": sum(pair["same_core_conclusion"] for pair in comparisons) / 3 if valid_pairs else None,
                "contradiction_rate": sum(pair["contradiction"] for pair in comparisons) / 3 if valid_pairs else None,
                "pair_results": comparisons if valid_pairs else None,
            })
    return output


def comparison_rows(runner, rows, paired_runtime=False):
    output = []
    primary = [row for row in rows if row["round"] == 1]
    common = common_scenarios(primary)
    for model in runner.report_models:
        own = [row for row in primary if row["model"] == model]
        opponents = [other for other in runner.report_models if other != model]
        paired_rows = [row for row in own if row["scenario_id"] in common]
        result = {"model": model,
                  "scope": "common valid round-1 scenarios only" if paired_runtime else
                  "quality: common valid round-1 scenarios only; runtime: all own round-1 attempts",
                  **metrics(paired_rows if paired_runtime else own)}
        paired_metrics = metrics(paired_rows)
        quality_fields = [dimension + "_mean" for dimension in WEIGHTS] + [
            "average_score", "pass", "partial", "fail", "pass_rate_scored", "pass_rate_all"]
        result.update({name: paired_metrics[name] for name in quality_fields})
        result.update(comparison_scored=len(paired_rows),
                      common_scoring_coverage=rate(len(common), len(runner.scenarios)),
                      comparison_status="complete" if len(common) == len(runner.scenarios) else "incomplete")
        wins = ties = losses = paired = 0
        if opponents:
            opponent = {row["scenario_id"]: row for row in primary if row["model"] == opponents[0]}
            for row in own:
                other = opponent.get(row["scenario_id"])
                if row["score"] is None or not other or other["score"] is None:
                    continue
                paired += 1
                wins += row["score"] > other["score"]
                losses += row["score"] < other["score"]
                ties += row["score"] == other["score"]
        result.update(paired_scenarios=paired, wins=wins, ties=ties, losses=losses,
                      win_rate=rate(wins, paired), tie_rate=rate(ties, paired), loss_rate=rate(losses, paired))
        if paired_runtime:
            # Missing telemetry must not create different latency/token samples on
            # the two sides. Keep only jointly observed telemetry within the common set.
            latency_ids = set(common)
            token_ids = set(common)
            for candidate in runner.report_models:
                candidate_rows = [row for row in primary if row["model"] == candidate]
                latency_ids &= {row["scenario_id"] for row in candidate_rows if row["latency_ms"] is not None}
                token_ids &= {row["scenario_id"] for row in candidate_rows
                              if all(row[field] is not None for field in ("input_tokens", "output_tokens", "total_tokens"))}
            latency_metrics = metrics([row for row in paired_rows if row["scenario_id"] in latency_ids])
            for field in ("latency_mean_ms", "latency_median_ms", "latency_p95_ms", "latency_min_ms", "latency_max_ms"):
                result[field] = latency_metrics[field]
            for field in ("input_tokens", "output_tokens", "total_tokens"):
                result[field] = total(row[field] for row in paired_rows if row["scenario_id"] in token_ids)
            result.update(latency_sample_size=len(latency_ids), token_sample_size=len(token_ids),
                          token_coverage=len(token_ids),
                          token_usage_scope="input/output/total totals on jointly observed token samples",
                          own_primary_answered=sum(row["status"] == "success" for row in own),
                          own_primary_scored=sum(row["score"] is not None for row in own))
        # Ratios only use jointly observed scores/resources, with explicit coverage.
        for resource in ("total_tokens", "credits"):
            observed = [row for row in paired_rows if row[resource] is not None]
            consumed = sum(row[resource] for row in observed)
            result[f"quality_points_per_{resource}"] = sum(row["score"] for row in observed) / consumed if consumed else None
            result[f"quality_resource_coverage_{resource}"] = len(observed)
        output.append(result)
    return output


def export_checkpoint_delivery(source, scenarios):
    """Read a saved run, recover valid grades in memory, and export; no load/save/run/API."""
    from types import SimpleNamespace
    from app.evaluation_comparison import ComparisonRunner
    from app.scenario_evaluation import EvaluationRunError, compute_dataset_version

    if source.is_dir():
        source = source / ("checkpoint.recovered.json" if (source / "checkpoint.recovered.json").exists() else "checkpoint.json")
    checkpoint = json.loads(source.read_text(encoding="utf-8"))
    answer_config = checkpoint.get("answer_config", {})
    if checkpoint.get("schema_version") != 2 or answer_config.get("dataset_version") != compute_dataset_version(scenarios):
        raise EvaluationRunError("Checkpoint schema/dataset mismatch; final export requires the original v2 dataset")
    judge_config = checkpoint["judge_config"]
    groq = answer_config["models"]["groq"]
    runner = ComparisonRunner(
        scenarios=scenarios, output_dir=source.parent,
        live=answer_config["mode"] == "live", recover_only=True,
        config=SimpleNamespace(groq_model=groq["model"], groq_base_url=groq["endpoint"]),
        batch_size=judge_config["batch_size"],
    )
    # Use the recorded model/rubric metadata, not today's environment configuration.
    runner.checkpoint = checkpoint
    runner.answer_config, runner.judge_config = answer_config, judge_config
    runner.report_models = list(answer_config["models"])
    runner.groups()
    runner.recover_saved()  # Local parsing only; mutations stay in memory.
    grades, pairs = runner.grades()
    all_rows = rows_for(runner, grades)
    primary = [row for row in all_rows if row["round"] == 1]
    answered = [row for row in all_rows if row["status"] == "success"
                and isinstance(row["answer"], str) and row["answer"].strip()]
    mmi = [row for row in primary if row["model"] == "mmi" and row["status"] == "success" and row["score"] is not None]
    comparison = comparison_rows(runner, all_rows, paired_runtime=True)
    common = common_scenarios(primary)
    all_consistency = consistency_rows(runner, all_rows, pairs)
    consistency = [row for row in all_consistency if row["complete"]]
    expected = sum(scenario.consistency_test for scenario in scenarios)
    observed_limits = any("429" in (record.get("error") or "") or "rate limit" in (record.get("error") or "").lower()
                          for key, record in checkpoint["answers"].items() if key.startswith("groq:"))
    mmi_summary = metrics(mmi)
    overview = [
        {"metric": "report_scope", "value": "Final delivery from existing checkpoint; no further API evaluation"},
        {"metric": "source_checkpoint", "value": str(source.resolve())},
        {"metric": "checkpoint_updated_at", "value": checkpoint.get("updated_at")},
        {"metric": "mode", "value": answer_config["mode"]},
        {"metric": "planned_scenarios_per_model", "value": len(scenarios)},
        {"metric": "mmi_valid_primary_scenarios", "value": len(mmi)},
        {"metric": "mmi_primary_complete", "value": len(mmi) == len(scenarios)},
        {"metric": "common_valid_primary_scenarios", "value": len(common)},
        {"metric": "comparison_coverage_of_plan", "value": rate(len(common), len(scenarios))},
        {"metric": "baseline_rate_limiting_observed", "value": observed_limits},
        {"metric": "baseline_scope", "value": "Valid subset used for comparison; recorded API rate limits restricted coverage"
         if observed_limits else "Valid subset used for comparison; see actual coverage below"},
        {"metric": "interpretation", "value": "Subset comparison only; not a completed 200-scenario Baseline evaluation or proof of overall superiority"},
        {"metric": "quality_scope", "value": "Round 1 only, identical common valid scenarios for both models"},
        {"metric": "latency_token_scope", "value": "Within common valid scenarios, each metric uses identical jointly observed telemetry samples; sample sizes shown"},
        {"metric": "latency_definition", "value": "Sum of recorded HTTP attempts, excluding cooldown; P95 nearest rank"},
        {"metric": "missing_values", "value": "N/A; unscored answers excluded from quality statistics; no imputation"},
        {"metric": "consistency_scope", "value": "Only complete triples with three valid grades and all three valid pair judgments"},
        {"metric": "dataset_version", "value": answer_config["dataset_version"]},
        {"metric": "judge_configuration", "value": judge_config},
        {"metric": "quality_weights", "value": WEIGHTS},
    ]
    for model in runner.report_models:
        selected = [row for row in primary if row["model"] == model]
        coverage = metrics(selected)
        for field in ("runs", "succeeded", "scored", "answer_coverage", "scoring_coverage"):
            overview.append({"metric": f"{model}.primary.{field}", "value": coverage[field]})
        samples = [row for row in consistency if row["model"] == model]
        overview.extend([
            {"metric": f"{model}.consistency_sample_size", "value": len(samples)},
            {"metric": f"{model}.consistency_planned", "value": expected},
            {"metric": f"{model}.consistency_coverage", "value": rate(len(samples), expected)},
        ])
        for field in ("score_stddev_population", "verdict_agreement", "core_conclusion_agreement", "contradiction_rate"):
            overview.append({"metric": f"{model}.consistency.{field}", "value": average(row[field] for row in samples)})
    overview.extend({"metric": f"mmi.full_valid_primary.{field}", "value": value} for field, value in mmi_summary.items())
    directory = source.parent / "reports" / ("delivery-" + datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
    directory.mkdir(parents=True, exist_ok=False)
    result = {"report_directory": str(directory.resolve()), "source_checkpoint": str(source.resolve()),
              "planned_scenarios_per_model": len(scenarios), "common_valid_scenarios": len(common),
              "common_scenario_ids": sorted(common), "overview": overview,
              "mmi_analysis": mmi, "mmi_summary": mmi_summary, "model_comparison": comparison,
              "scenario_results": answered, "consistency": consistency}
    (directory / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    with (directory / "results.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(all_rows[0]))
        writer.writeheader()
        writer.writerows({key: cell(value) for key, value in row.items()} for row in answered)
    consistency_notes = [f"{model}: {sum(row['model'] == model for row in consistency)}/{expected} complete valid cases; "
                         "incomplete cases excluded." for model in runner.report_models]
    workbook(directory / "report.xlsx", [
        ("Overview", overview), ("MMI Analysis", mmi), ("Model Comparison", comparison),
        ("Scenario Results", answered), ("Consistency Analysis", consistency),
    ], notes={
        "MMI Analysis": [f"MMI: {len(mmi)}/{len(scenarios)} valid primary results. "
                         f"Mean quality: {cell(mmi_summary['average_score'])}/100; "
                         f"Pass rate: {cell(mmi_summary['pass_rate_scored'])}. Repeated rounds excluded."],
        "Model Comparison": [f"Identical quality sample: {len(common)} common valid primary scenarios. "
                             "Latency and token sample sizes are reported separately; missing telemetry is N/A."],
        "Scenario Results": ["Successful answers only, including repeated rounds. Unscored answers show N/A and are excluded from quality statistics."],
        "Consistency Analysis": consistency_notes,
    })
    summary = ["# Final Scenario Evaluation Report", "",
               f"Planned: {len(scenarios)} scenarios per model.",
               f"MMI valid primary results: {len(mmi)}/{len(scenarios)}.",
               f"Model comparison: {len(common)} common valid primary scenarios.",
               "Baseline coverage is limited; this is an observed-subset comparison, not a full Baseline benchmark.",
               "No APIs called; original checkpoint and historical reports preserved.", ""]
    for item in comparison:
        summary.append(f"- {item['model']}: paired mean {cell(item['average_score'])}; "
                       f"Pass rate {cell(item['pass_rate_scored'])}; "
                       f"wins/ties/losses {item['wins']}/{item['ties']}/{item['losses']}.")
    (directory / "summary.md").write_text("\n".join(summary) + "\n", encoding="utf-8")
    return result


def common_scenarios(primary):
    # Always require BOTH candidates, even for a --models groq-only execution.
    sets = [{row["scenario_id"] for row in primary
             if row["model"] == model and row["status"] == "success" and row["score"] is not None}
            for model in ("mmi", "groq")]
    return sets[0] & sets[1]


def export_report(runner):
    report_dir = runner.output_dir / "reports" / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    report_dir.mkdir(parents=True, exist_ok=False)
    grades, pairs = runner.grades()
    rows = rows_for(runner, grades)
    consistency = consistency_rows(runner, rows, pairs)
    comparison = comparison_rows(runner, rows)
    common = common_scenarios([row for row in rows if row["round"] == 1])
    complete = (set(runner.report_models) == {"mmi", "groq"}
                and all(row["status"] == "success" and row["score"] is not None for row in rows)
                and all(item["complete"] for item in consistency))
    evaluation_status = "complete" if complete else "incomplete"
    categories = []
    for model in runner.report_models:
        for category in sorted({scenario.type for scenario in runner.scenarios}):
            for difficulty in sorted({scenario.difficulty for scenario in runner.scenarios}):
                selected = [row for row in rows if row["model"] == model and row["round"] == 1
                            and row["category"] == category and row["difficulty"] == difficulty]
                if selected:
                    category_metrics = metrics(selected)
                    paired_metrics = metrics([row for row in selected if row["scenario_id"] in common])
                    for field in [dimension + "_mean" for dimension in WEIGHTS] + [
                            "average_score", "pass", "partial", "fail", "pass_rate_scored", "pass_rate_all"]:
                        category_metrics[field] = paired_metrics[field]
                    categories.append({"model": model, "category": category, "difficulty": difficulty,
                                       **category_metrics, "comparison_scored": paired_metrics["scored"],
                                       "quality_scope": "common valid primary scenarios only"})
    errors = []
    for stage, table in (("answer", runner.checkpoint["answers"]), ("judge", runner.checkpoint["judges"])):
        for key, record in table.items():
            for index, attempt in enumerate(record["attempts"], 1):
                if attempt["status"] != "success":
                    errors.append({"stage": stage, "task": key, "attempt": index, **attempt})
            if record.get("parse_error"):
                errors.append({"stage": stage, "task": key, "error": record["parse_error"], "code": "historical_bad_judgement",
                               "current_scoring_status": record.get("scoring_status")})
            for error in record.get("validation", {}).get("errors", []):
                response_id = error.get("response_id")
                resolved = response_id in runner.checkpoint.get("validated_grades", {}) if response_id else False
                errors.append({"stage": stage, "task": key, **error, "code": "per_entry_validation",
                               "resolved": resolved})
    overview = [
        {"metric": "mode", "value": runner.answer_config["mode"]},
        {"metric": "dataset_version", "value": runner.answer_config["dataset_version"]},
        {"metric": "rubric", "value": runner.judge_config},
        {"metric": "test_configuration", "value": runner.answer_config},
        {"metric": "quality_weights", "value": WEIGHTS},
        {"metric": "score_formula", "value": "100 * sum(score/5 * active weight) / sum(active weights); no latency"},
        {"metric": "evaluation_status", "value": evaluation_status},
        {"metric": "common_valid_scenarios", "value": len(common)},
        {"metric": "common_primary_coverage", "value": rate(len(common), len(runner.scenarios))},
        {"metric": "comparison_scope", "value": "Quality uses ONLY common valid round-1 scenarios. Missing grades are excluded, not zero or Pass. Runtime retains all own attempts."},
        {"metric": "model_limits", "value": runner.checkpoint.get("model_limits", {})},
        {"metric": "latency", "value": "Successful runs only; sum of HTTP attempts excluding backoff; P95 nearest rank"},
        {"metric": "cost_notes", "value": "Provider-reported costs only; credits and currencies are separate; partial coverage sums are lower bounds"},
        {"metric": "missing_values", "value": "N/A; no fabricated token usage, cost or latency"},
        {"metric": "consistency_definition", "value": "Population score SD; modal verdict fraction; semantic agreement and contradiction across 3 unordered pairs"},
        {"metric": "mock_results", "value": "Synthetic fixed scores are not evidence of model quality"},
        {"metric": "full_text", "value": "Excel cells limited to 32767 characters; full text is preserved in JSON/CSV/checkpoint"},
    ]
    for model in runner.report_models:
        all_runs = metrics([row for row in rows if row["model"] == model])
        overview.extend({"metric": f"{model}.all_runs.{key}", "value": value} for key, value in all_runs.items()
                        if key not in {dimension + "_mean" for dimension in WEIGHTS}
                        | {"average_score", "pass", "partial", "fail", "pass_rate_scored", "pass_rate_all"})
        complete = [row for row in consistency if row["model"] == model and row["complete"]]
        overview.append({"metric": f"{model}.consistency_complete", "value": len(complete)})
        expected = sum(scenario.consistency_test for scenario in runner.scenarios)
        overview.append({"metric": f"{model}.consistency_expected", "value": expected})
        overview.append({"metric": f"{model}.consistency_coverage", "value": rate(len(complete), expected)})
        primary_metrics = metrics([row for row in rows if row["model"] == model and row["round"] == 1])
        overview.extend({"metric": f"{model}.primary.{key}", "value": primary_metrics[key]}
                        for key in ("runs", "succeeded", "scored", "answer_coverage", "scoring_coverage"))
        for name in ("score_stddev_population", "verdict_agreement", "core_conclusion_agreement", "contradiction_rate"):
            overview.append({"metric": f"{model}.consistency.{name}", "value": average(row[name] for row in complete)})
    judge_calls = []
    for key, record in runner.checkpoint["judges"].items():
        response = record.get("response", {})
        # Include all known paid Judge attempts, including malformed replies later retried.
        tokens_in = total((attempt.get("usage") or {}).get("input_tokens") for attempt in record["attempts"])
        tokens_out = total((attempt.get("usage") or {}).get("output_tokens") for attempt in record["attempts"])
        judge_calls.append({"batch": key, "status": record["status"], "parse_error": record.get("parse_error"),
                            "attempts": record["attempts"], "usage": response.get("usage"),
                            "input_tokens": tokens_in, "output_tokens": tokens_out,
                            "latency_ms": total(attempt.get("latency_ms") for attempt in record["attempts"])})
    overview.extend({"metric": f"judge.{call['batch']}.{key}", "value": value}
                    for call in judge_calls for key, value in call.items() if key != "batch")
    overview.extend([
        {"metric": "judge.http_attempts", "value": sum(len(call["attempts"]) for call in judge_calls) if runner.live else 0},
        {"metric": "judge.input_tokens", "value": total(call["input_tokens"] for call in judge_calls)},
        {"metric": "judge.output_tokens", "value": total(call["output_tokens"] for call in judge_calls)},
        {"metric": "judge.actual_cost", "value": None},
        {"metric": "judge.credits", "value": None},
    ])
    result = {"report_directory": str(report_dir.resolve()),
              "evaluation_status": evaluation_status, "common_valid_scenarios": len(common),
              "common_scenario_ids": sorted(common),
              "configuration": {"answer": runner.answer_config, "judge": runner.judge_config},
              "model_comparison": comparison, "scenario_results": rows, "consistency": consistency,
              "category_difficulty": categories, "errors": errors, "judge_calls": judge_calls,
              "overview": overview}
    (report_dir / "results.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    with (report_dir / "results.csv").open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows({key: cell(value) for key, value in row.items()} for row in rows)
    workbook(report_dir / "report.xlsx", [
        ("Overview", overview), ("Scenario Results", rows),
        ("Category & Difficulty Analysis", categories), ("Model Comparison", comparison),
        ("Consistency", consistency), ("Error Analysis", errors),
    ])
    summary = ["# Scenario Evaluation", "", f"Mode: {runner.answer_config['mode']}",
               f"Rubric: {RUBRIC_VERSION}", f"Evaluation: {evaluation_status.upper()}",
               f"Common valid primary scenarios: {len(common)}/{len(runner.scenarios)}", "",
               "Quality comparison uses only common valid primary scenarios; missing results are excluded.",
               "" if evaluation_status == "complete" else "WARNING: incomplete coverage; these are provisional subset results.", ""]
    summary.extend(f"- {item['model']}: answers {item['succeeded']}/{item['runs']} "
                   f"({cell(item['answer_coverage'])}); valid scores {item['scored']}/{item['runs']} "
                   f"({cell(item['scoring_coverage'])}); paired mean {cell(item['average_score'])}; "
                   f"paired Pass rate {cell(item['pass_rate_scored'])}"
                   for item in comparison)
    for model in runner.report_models:
        expected = sum(scenario.consistency_test for scenario in runner.scenarios)
        valid = sum(item["model"] == model and item["complete"] for item in consistency)
        summary.append(f"- {model}: complete consistency cases {valid}/{expected} (coverage {cell(rate(valid, expected))})")
    (report_dir / "summary.md").write_text("\n".join(summary) + "\n", encoding="utf-8")
    return result


def cell(value):
    if value is None:
        return "N/A"
    return json.dumps(value, ensure_ascii=False) if isinstance(value, (dict, list)) else value


def workbook(path, sheets, notes=None):
    from openpyxl import Workbook
    from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    book = Workbook()
    book.remove(book.active)
    for name, rows in sheets:
        sheet = book.create_sheet(name)
        for note in (notes or {}).get(name, []):
            sheet.append([note])
        if (notes or {}).get(name):
            sheet.append([])
        columns = list(dict.fromkeys(key for row in rows for key in row)) if rows else ["status"]
        sheet.append(columns)
        header_row = sheet.max_row
        for note_row in range(1, len((notes or {}).get(name, [])) + 1):
            sheet.merge_cells(start_row=note_row, start_column=1, end_row=note_row,
                              end_column=min(8, len(columns)))
            sheet.row_dimensions[note_row].height = 36
        if not rows:
            sheet.append(["No entries"])
        for row in rows:
            sheet.append([cell(row.get(key)) for key in columns])
        for line in sheet:
            for item in line:
                if isinstance(item.value, str):
                    item.value = ILLEGAL_CHARACTERS_RE.sub("", item.value)[:32767]
                    item.data_type = "s"  # Provider text must never become an Excel formula.
                item.alignment = Alignment(vertical="top", wrap_text=True)
        for item in sheet[header_row]:
            item.font = Font(bold=True, color="FFFFFF")
            item.fill = PatternFill("solid", fgColor="24476A")
        sheet.freeze_panes = f"A{header_row + 1}"
        sheet.auto_filter.ref = f"A{header_row}:{get_column_letter(len(columns))}{sheet.max_row}"
        for index, column in enumerate(columns, 1):
            sheet.column_dimensions[get_column_letter(index)].width = 45 if column in {
                "question", "answer", "value", "comment", "error", "reference_context"} else 22
    book.save(path)
