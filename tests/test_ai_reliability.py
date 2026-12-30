"""Hybrid AI provider reliability tests for DataPrism AI."""

import unittest
from types import SimpleNamespace
from unittest.mock import patch

from backend import ai_provider as ai


class AIReliabilityTests(unittest.TestCase):

    def setUp(self):
        self.messages = [
            {"role": "user", "content": "Reply READY"}
        ]

    def test_01_primary_model_success(self):

        with patch.object(
            ai, "_generate", return_value="READY"
        ) as generate:

            result = ai.generate_response(
                self.messages,
                model=ai.ADVANCED_MODEL
            )

        self.assertEqual(result, "READY")
        self.assertEqual(
            generate.call_args.args[1],
            ai.ADVANCED_MODEL
        )

    def test_02_automatic_fallback(self):

        with patch.object(
            ai,
            "_generate",
            side_effect=[
                ai.AIProviderError("Primary unavailable"),
                "RECOVERED"
            ]
        ) as generate:

            result = ai.generate_response(
                self.messages,
                model=ai.ADVANCED_MODEL
            )

        self.assertEqual(result, "RECOVERED")
        self.assertEqual(generate.call_count, 2)
        self.assertEqual(
            generate.call_args_list[1].args[1],
            ai.FALLBACK_MODEL
        )

    def test_03_fallback_disabled(self):

        with patch.object(
            ai,
            "_generate",
            side_effect=ai.AIProviderError("Unavailable")
        ) as generate:

            with self.assertRaises(ai.AIProviderError):

                ai.generate_response(
                    self.messages,
                    model=ai.ADVANCED_MODEL,
                    allow_fallback=False
                )

        self.assertEqual(generate.call_count, 1)

    def test_04_both_models_unavailable(self):

        with patch.object(
            ai,
            "_generate",
            side_effect=ai.AIProviderError("Unavailable")
        ) as generate:

            with self.assertRaises(ai.AIProviderError):

                ai.generate_response(
                    self.messages,
                    model=ai.ADVANCED_MODEL
                )

        self.assertEqual(generate.call_count, 2)

    def test_05_empty_messages_rejected(self):

        with self.assertRaises(ValueError):
            ai.generate_response([])

    def test_06_low_memory_unloading(self):

        with (
            patch.object(
                ai.psutil,
                "virtual_memory",
                return_value=SimpleNamespace(
                    available=400 * 1024**2
                )
            ),
            patch.object(ai, "_request") as request
        ):

            result = ai.release_model_under_pressure(
                ai.ADVANCED_MODEL
            )

        self.assertTrue(result)
        self.assertEqual(
            request.call_args.args[0],
            "/api/generate"
        )
        self.assertEqual(
            request.call_args.args[1]["keep_alive"],
            0
        )

    def test_07_healthy_memory_retains_model(self):

        with (
            patch.object(
                ai.psutil,
                "virtual_memory",
                return_value=SimpleNamespace(
                    available=3 * 1024**3
                )
            ),
            patch.object(ai, "_request") as request
        ):

            result = ai.release_model_under_pressure(
                ai.ADVANCED_MODEL
            )

        self.assertFalse(result)
        request.assert_not_called()

    def test_08_cleanup_failure_safe(self):

        with (
            patch.object(
                ai.psutil,
                "virtual_memory",
                return_value=SimpleNamespace(
                    available=400 * 1024**2
                )
            ),
            patch.object(
                ai,
                "_request",
                side_effect=ai.AIProviderError(
                    "Unloading unavailable"
                )
            )
        ):

            result = ai.release_model_under_pressure(
                ai.ADVANCED_MODEL
            )

        self.assertFalse(result)

    def test_09_successful_generation_preserved(self):

        with (
            patch.object(
                ai,
                "_memory_managed_generate",
                return_value="READY"
            ),
            patch.object(
                ai,
                "release_model_under_pressure",
                return_value=True
            ) as release
        ):

            result = ai._generate(
                self.messages,
                ai.ADVANCED_MODEL,
                0,
                16,
                False
            )

        self.assertEqual(result, "READY")
        release.assert_called_once_with(
            ai.ADVANCED_MODEL
        )

    def test_10_offline_provider_status(self):

        with patch.object(
            ai,
            "_available_models",
            side_effect=ai.AIProviderError("Offline")
        ):

            status = ai.provider_status()

        self.assertEqual(status["status"], "offline")

    def test_11_online_provider_status(self):

        with patch.object(
            ai,
            "_available_models",
            return_value=[
                ai.AI_MODEL,
                ai.ADVANCED_MODEL
            ]
        ):

            status = ai.provider_status()

        self.assertEqual(status["status"], "online")
        self.assertTrue(status["advanced_available"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
