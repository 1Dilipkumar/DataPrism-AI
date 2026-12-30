"""Cross-domain and dataset robustness tests for DataPrism AI."""

import unittest
from unittest.mock import patch

import pandas as pd

from backend.dataset_engine import understand_dataset
from backend.conversation_engine import ask_eclipse
from backend.sql_engine import execute_sql, clear_sql_cache


DATASETS = [
    (
        "Sales",
        {
            "OrderID": [1, 2, 3, 4],
            "Category": ["Books", "Home", "Books", "Home"],
            "Quantity": [2, 4, 6, 8],
            "TotalAmount": [100, 200, 300, 400],
            "OrderStatus": ["Completed"] * 4
        },
        "TotalAmount",
        1000
    ),
    (
        "Human Resources",
        {
            "EmployeeID": [1, 2, 3, 4],
            "Department": ["IT", "HR", "IT", "Finance"],
            "MonthlyIncome": [60000, 45000, 80000, 55000],
            "YearsAtCompany": [2, 3, 4, 5],
            "Attrition": ["No", "Yes", "No", "No"]
        },
        "MonthlyIncome",
        240000
    ),
    (
        "Education",
        {
            "StudentID": [1, 2, 3, 4],
            "Subject": ["Math", "Science", "Math", "Science"],
            "Score": [80, 70, 90, 60],
            "Grade": ["A", "B", "A", "C"]
        },
        "Score",
        300
    ),
    (
        "Healthcare",
        {
            "PatientID": [1, 2, 3, 4],
            "Hospital": ["A", "B", "A", "B"],
            "Diagnosis": ["X", "Y", "X", "Z"],
            "TreatmentCost": [1000, 2000, 3000, 4000]
        },
        "TreatmentCost",
        10000
    ),
    (
        "Finance",
        {
            "TransactionID": [1, 2, 3, 4],
            "AccountID": [101, 102, 101, 103],
            "Expense": [1000, 2000, 1500, 2500],
            "TransactionType": ["Debit"] * 4
        },
        "Expense",
        7000
    ),
    (
        "Marketing",
        {
            "CampaignID": [1, 2, 3, 4],
            "Channel": ["Email", "Social", "Email", "Search"],
            "Impressions": [1000, 2000, 3000, 4000],
            "Clicks": [100, 200, 300, 400],
            "Conversions": [10, 20, 30, 40]
        },
        "Clicks",
        1000
    ),
    (
        "Supply Chain",
        {
            "SupplierID": [1, 2, 3, 4],
            "Warehouse": ["A", "B", "A", "C"],
            "InventoryQuantity": [100, 200, 300, 400],
            "LeadTime": [2, 4, 6, 8]
        },
        "InventoryQuantity",
        1000
    ),
    (
        "General",
        {
            "Sample": ["A", "B", "C", "D"],
            "Measurement": [10, 20, 30, 40]
        },
        "Measurement",
        100
    )
]


class DatasetRobustnessTests(unittest.TestCase):

    def tearDown(self):
        clear_sql_cache()

    def ask(self, df, question):

        context = understand_dataset(
            df, "Synthetic regression dataset"
        )

        with patch(
            "backend.conversation_engine.generate_response",
            side_effect=AssertionError(
                "Unexpected LLM dependency"
            )
        ):
            return ask_eclipse(
                question,
                df=df,
                context=context
            )

    def test_01_cross_domain_schema(self):

        for domain, data, metric, expected in DATASETS:

            with self.subTest(domain=domain):

                df = pd.DataFrame(data)

                context = understand_dataset(
                    df, "Synthetic regression dataset"
                )

                names = [
                    column["column_name"]
                    for column in context["schema"]
                ]

                self.assertEqual(names, list(df.columns))

                print(
                    "\nExpected domain:", domain,
                    "| Detected:", context["domain"]
                )

    def test_02_cross_domain_record_count(self):

        for domain, data, metric, expected in DATASETS:

            with self.subTest(domain=domain):

                result = self.ask(
                    pd.DataFrame(data),
                    "How many records are there?"
                )

                self.assertEqual(result["status"], "success")
                self.assertEqual(result["model"], "deterministic")
                self.assertEqual(result["result"]["rows"], [[4]])

    def test_03_cross_domain_sql(self):

        for domain, data, metric, expected in DATASETS:

            with self.subTest(domain=domain):

                result = execute_sql(
                    pd.DataFrame(data),
                    f'SELECT SUM("{metric}") FROM dataset'
                )

                self.assertEqual(
                    result["rows"], [[expected]]
                )

    def test_04_missing_values_detected(self):

        df = pd.DataFrame({
            "Quantity": [10, None, 30, None]
        })

        context = understand_dataset(df, "Missing values")

        self.assertEqual(
            context["schema"][0]["missing_count"], 2
        )

    def test_05_null_safe_aggregation(self):

        df = pd.DataFrame({
            "Quantity": [10, None, 30, None]
        })

        result = execute_sql(
            df,
            "SELECT COUNT(*), COUNT(Quantity), "
            "SUM(Quantity), AVG(Quantity) FROM dataset"
        )

        self.assertEqual(
            result["rows"], [[4, 2, 40, 20]]
        )

    def test_06_all_missing_measure(self):

        df = pd.DataFrame({
            "Quantity": pd.Series(
                [None, None, None], dtype="float64"
            )
        })

        result = execute_sql(
            df,
            "SELECT SUM(Quantity), AVG(Quantity), "
            "COUNT(Quantity) FROM dataset"
        )

        self.assertEqual(
            result["rows"], [[None, None, 0]]
        )

    def test_07_duplicate_records_preserved(self):

        df = pd.DataFrame({
            "OrderID": [1, 1, 2, 3],
            "Quantity": [10, 10, 20, 30]
        })

        original = df.copy(deep=True)

        understand_dataset(df, "Duplicate records")

        result = execute_sql(
            df,
            "SELECT COUNT(*), COUNT(DISTINCT OrderID), "
            "SUM(Quantity) FROM dataset"
        )

        self.assertEqual(
            result["rows"], [[4, 3, 70]]
        )

        pd.testing.assert_frame_equal(df, original)

    def test_08_unicode_columns(self):

        df = pd.DataFrame({
            "Café Amount": [100, 200, 300],
            "City Name": ["Hyderabad", "Mumbai", "Delhi"]
        })

        result = execute_sql(
            df,
            'SELECT SUM("Café Amount") FROM dataset'
        )

        self.assertEqual(result["rows"], [[600]])

    def test_09_unicode_values(self):

        df = pd.DataFrame({
            "City": ["東京", "Hyderabad", "東京"],
            "Quantity": [10, 20, 30]
        })

        result = execute_sql(
            df,
            "SELECT SUM(Quantity) FROM dataset "
            "WHERE City = '東京'"
        )

        self.assertEqual(result["rows"], [[40]])

    def test_10_mixed_data_types(self):

        df = pd.DataFrame({
            "Measurement": pd.Series(
                [100, "Unknown", 200, None],
                dtype="object"
            )
        })

        original = df.copy(deep=True)

        understand_dataset(df, "Mixed data types")

        result = execute_sql(
            df,
            "SELECT COUNT(*), COUNT(Measurement) FROM dataset"
        )

        self.assertEqual(result["rows"], [[4, 3]])

        pd.testing.assert_frame_equal(df, original)

    def test_11_ambiguous_dates(self):

        df = pd.DataFrame({
            "OrderDate": [
                "01/02/2024",
                "2024-03-01",
                "Unknown"
            ],
            "Quantity": [10, 20, 30]
        })

        result = self.ask(
            df,
            "Show total Quantity by month using OrderDate"
        )

        self.assertEqual(result["status"], "clarify")

    def test_12_zero_and_negative_values(self):

        df = pd.DataFrame({
            "Amount": [-100, 0, 100, 200]
        })

        result = execute_sql(
            df,
            "SELECT SUM(Amount), MIN(Amount), "
            "MAX(Amount), AVG(Amount) FROM dataset"
        )

        self.assertEqual(
            result["rows"], [[200, -100, 200, 50]]
        )

    def test_13_single_record(self):

        df = pd.DataFrame({
            "Quantity": [25]
        })

        result = self.ask(
            df, "How many records are there?"
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["result"]["rows"], [[1]])

    def test_14_missing_category(self):

        df = pd.DataFrame({
            "Category": ["A", None, "B", "A"],
            "Quantity": [10, 20, 30, 40]
        })

        result = execute_sql(
            df,
            "SELECT SUM(Quantity) FROM dataset "
            "WHERE Category IS NULL"
        )

        self.assertEqual(result["rows"], [[20]])

    def test_15_non_destructive_analysis(self):

        for domain, data, metric, expected in DATASETS:

            with self.subTest(domain=domain):

                df = pd.DataFrame(data)
                original = df.copy(deep=True)

                understand_dataset(df, domain)

                execute_sql(
                    df,
                    f'SELECT SUM("{metric}") FROM dataset',
                    cache_key=domain
                )

                pd.testing.assert_frame_equal(
                    df, original
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
