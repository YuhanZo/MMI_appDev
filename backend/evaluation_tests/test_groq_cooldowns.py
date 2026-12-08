"""Pure local regressions: no EvaluationRunner.run(), model calls or report export."""

import copy
import unittest
from datetime import datetime
from unittest.mock import patch

from app.evaluation_comparison import (
    COOLDOWN_PARSER_VERSION,
    duration_seconds,
    groq_limit,
    repair_legacy_groq_cooldowns,
)


class GroqCooldownTests(unittest.TestCase):
    def setUp(self):
        blocker = patch("httpx.Client.send", side_effect=AssertionError("Network forbidden in cooldown tests"))
        blocker.start()
        self.addCleanup(blocker.stop)

    def test_duration_units_and_compounds(self):
        for text, expected in {
            "532.5ms": .5325, "0ms": 0, "2s": 2, "1.5m": 90,
            "1m250ms": 60.25, "21m19.152s": 1279.152,
            "1h2m3s4ms": 3723.004, "  .5 s ": .5,
        }.items():
            with self.subTest(text=text):
                self.assertAlmostEqual(duration_seconds(text), expected)

    def test_invalid_duration_does_not_become_minutes(self):
        for value in ("", "invalid", "1month", "-2s", "5", "NaN", None):
            with self.subTest(value=value):
                self.assertIsNone(duration_seconds(value))

    def test_provider_millisecond_message(self):
        scope, wait = groq_limit("tokens per minute (TPM). Please try again in 532.5ms.", {})
        self.assertEqual(scope, "minute")
        self.assertAlmostEqual(wait, .5325)

    def test_daily_limit_is_not_a_minute_limit(self):
        scope, wait = groq_limit("tokens per day (TPD). Please try again in 21m19.152s.", {})
        self.assertEqual(scope, "daily")
        self.assertAlmostEqual(wait, 1279.152)

    def test_retry_after_seconds_is_respected(self):
        self.assertEqual(groq_limit("Please try again in 532.5ms.", {"retry-after": "2"})[1], 2)
        self.assertAlmostEqual(groq_limit("", {"retry-after": "250ms"})[1], .25)
        self.assertEqual(groq_limit("Please try again in 0ms.", {})[1], 0)

    def test_http_date_is_respected(self):
        with patch("app.evaluation_comparison.time.time", return_value=0):
            self.assertEqual(groq_limit("", {"retry-after": "Thu, 01 Jan 1970 00:00:10 GMT"})[1], 10)

    def legacy_checkpoint(self):
        timestamp = "2026-12-08T03:00:00+00:00"
        observed = datetime.fromisoformat(timestamp).timestamp()
        message = "Groq returned 429: tokens per minute (TPM). Please try again in 532.5ms."
        return {
            "updated_at": timestamp,
            "answers": {
                "groq:example:1": {
                    "status": "retry_wait", "error": message, "retry_at": observed + 31952,
                    "attempts": [{"started_at": timestamp, "latency_ms": 0, "error": message}],
                },
                "mmi:example:1": {"status": "success", "response": {"text": "Saved answer"}},
            },
            "validated_grades": {"saved": {"score": 90}},
            "model_limits": {"groq": {"scope": "minute", "observed_at": timestamp,
                                       "error": message, "retry_at": observed + 31952}},
        }

    def test_legacy_timers_are_rebased_to_original_time_not_resume_time(self):
        checkpoint = self.legacy_checkpoint()
        original = copy.deepcopy(checkpoint)
        observed = datetime.fromisoformat(checkpoint["updated_at"]).timestamp()
        with patch("app.evaluation_comparison.time.time", return_value=observed + 100):
            self.assertEqual(repair_legacy_groq_cooldowns(checkpoint), 2)
        self.assertEqual(checkpoint["answers"]["groq:example:1"]["retry_at"], observed + 2)
        self.assertEqual(checkpoint["model_limits"]["groq"]["retry_at"], observed + 2)
        self.assertEqual(checkpoint["validated_grades"], original["validated_grades"])
        self.assertEqual(checkpoint["answers"]["mmi:example:1"], original["answers"]["mmi:example:1"])
        self.assertEqual(checkpoint["cooldown_migrations"][0]["previous_retry_at"], observed + 31952)
        self.assertEqual(repair_legacy_groq_cooldowns(checkpoint), 0)

    def test_unknown_historical_time_discards_only_the_timer(self):
        checkpoint = self.legacy_checkpoint()
        checkpoint["updated_at"] = "unknown"
        checkpoint["answers"]["groq:example:1"]["attempts"][0]["started_at"] = "unknown"
        repair_legacy_groq_cooldowns(checkpoint)
        self.assertNotIn("retry_at", checkpoint["answers"]["groq:example:1"])
        self.assertEqual(checkpoint["answers"]["groq:example:1"]["status"], "retry_wait")
        self.assertEqual(checkpoint["validated_grades"], {"saved": {"score": 90}})

    def test_new_version_preserves_long_legitimate_cooldowns(self):
        checkpoint = self.legacy_checkpoint()
        checkpoint["cooldown_parser_version"] = COOLDOWN_PARSER_VERSION
        original = copy.deepcopy(checkpoint)
        self.assertEqual(repair_legacy_groq_cooldowns(checkpoint), 0)
        self.assertEqual(checkpoint, original)

    def test_daily_and_successful_records_are_untouched(self):
        checkpoint = self.legacy_checkpoint()
        checkpoint["answers"]["groq:example:1"]["error"] = "tokens per day (TPD). Please try again in 20m."
        checkpoint["model_limits"]["groq"]["scope"] = "daily"
        original = copy.deepcopy(checkpoint)
        repair_legacy_groq_cooldowns(checkpoint)
        self.assertEqual(checkpoint["answers"], original["answers"])
        self.assertEqual(checkpoint["model_limits"], original["model_limits"])


if __name__ == "__main__":
    unittest.main()
