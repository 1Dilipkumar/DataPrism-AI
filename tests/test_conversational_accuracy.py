import unittest
from unittest.mock import patch

import pandas as pd

from backend import conversation_engine as chat
from backend.dataset_engine import understand_dataset


class ConversationalAccuracyTests(unittest.TestCase):

    def setUp(self):

        self.df = pd.DataFrame({
            "Department": ["IT", "HR", "IT", "HR", "Sales"],
            "EmploymentStatus": [
                "Active", "Active", "Terminated", None, "Active"
            ],
            "Salary": [50000, 60000, None, 70000, 80000]
        })

        self.context = understand_dataset(
            self.df, "Conversational Accuracy Test"
        )

    def ask(self, question, history=None):

        with patch.object(
            chat,
            "generate_sql_plan",
            side_effect=AssertionError(
                "Unexpected general SQL planning"
            )
        ) as planner:

            result = chat.ask_eclipse(
                question,
                df=self.df,
                context=self.context,
                history=history or []
            )

        planner.assert_not_called()

        self.assertEqual(
            result.get("engine"), "deterministic"
        )

        return result

    def test_01_department_distribution(self):

        result = self.ask("Count records by Department")

        self.assertEqual(result["status"], "success")
        self.assertEqual(
            dict(result["result"]["rows"]),
            {"IT": 2, "HR": 2, "Sales": 1}
        )

    def test_02_employment_status_distribution(self):

        result = self.ask(
            "Count records by EmploymentStatus"
        )

        self.assertEqual(result["status"], "success")

        self.assertEqual(
            result["result"]["columns"][0],
            "EmploymentStatus"
        )

        self.assertEqual(
            dict(result["result"]["rows"]),
            {"Active": 3, "Terminated": 1, None: 1}
        )

    def test_03_previous_group_does_not_override(self):

        history = [
            {
                "role": "user",
                "content": "Count records by Department"
            },
            {
                "role": "assistant",
                "content": "IT: 2, HR: 2, Sales: 1"
            }
        ]

        result = self.ask(
            "Count records by EmploymentStatus",
            history=history
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(
            result["result"]["columns"][0],
            "EmploymentStatus"
        )

    def test_04_unknown_grouping_column(self):

        result = self.ask(
            "Count records by UnknownColumn"
        )

        self.assertNotEqual(result["status"], "success")
        self.assertIn(
            "UnknownColumn",
            result.get("answer", "")
        )

    def test_05_case_insensitive_grouping(self):

        result = self.ask(
            "Count records by department"
        )

        self.assertEqual(
            dict(result["result"]["rows"]),
            {"IT": 2, "HR": 2, "Sales": 1}
        )

    def test_06_verified_quality(self):

        result = self.ask(
            "What are the main data quality issues in this dataset?"
        )

        answer = result.get("answer", "")

        self.assertIn("Missing cells: 2", answer)
        self.assertIn("Data completeness: 86.67%", answer)
        self.assertIn("EmploymentStatus", answer)
        self.assertIn("Salary", answer)

    def test_07_quality_duplicate_count(self):

        result = self.ask("Show data quality report")

        self.assertIn(
            "Duplicate records beyond the first occurrence: 0",
            result.get("answer", "")
        )

    def test_08_dataset_preservation(self):

        original = self.df.copy(deep=True)

        self.ask("Show data quality report")
        self.ask("Count records by Department")

        pd.testing.assert_frame_equal(
            self.df, original
        )



    def test_09_highest_average(self):

        result = self.ask(
            "Which department has the highest average Salary?"
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(
            result["result"]["rows"],
            [[1, "Sales", 80000.0]]
        )

    def test_10_lowest_average(self):

        result = self.ask(
            "Which department has the lowest average Salary?"
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(
            result["result"]["rows"],
            [[1, "IT", 50000.0]]
        )

    def test_11_highest_average_with_ties(self):

        self.df.loc[0, "Salary"] = 80000

        result = self.ask(
            "Which department has the highest average Salary?"
        )

        self.assertEqual(result["status"], "success")

        self.assertEqual(
            result["result"]["rows"],
            [
                [1, "IT", 80000.0],
                [1, "Sales", 80000.0]
            ]
        )

    def test_12_existing_top_two_ranking(self):

        result = self.ask(
            "Show top 2 departments by average Salary"
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(
            result["result"]["rows"],
            [
                [1, "Sales", 80000.0],
                [2, "HR", 65000.0]
            ]
        )

    def test_13_highest_record_count(self):

        result = self.ask(
            "Which department has the highest count of records?"
        )

        self.assertEqual(result["status"], "success")

        self.assertEqual(
            result["result"]["rows"],
            [
                [1, "HR", 2],
                [1, "IT", 2]
            ]
        )


if __name__ == "__main__":
    unittest.main()
