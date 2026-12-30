"""Permanent analytical regression tests for DataPrism AI."""

import math
import unittest
from unittest.mock import patch

import pandas as pd

from backend.conversation_engine import ask_eclipse
from backend.dataset_engine import understand_dataset
from backend.sql_engine import (
    execute_sql,
    clear_sql_cache,
    SQLValidationError,
    SQLExecutionError,
)
from backend.analytical_validator import (
    validate_analytical_completeness,
    AnalyticalValidationError,
)


from unittest.mock import patch

class AnalyticalRegressionTests(unittest.TestCase):

    def setUp(self):
        self.df = pd.DataFrame({
            "OrderID": [1, 2, 3, 4, 5, 6],
            "City": [
                "Hyderabad", "Mumbai", "Hyderabad",
                "Delhi", "Mumbai", "Hyderabad"
            ],
            "Category": [
                "Electronics", "Electronics", "Clothing",
                "Electronics", "Clothing", "Electronics"
            ],
            "Product": [
                "Laptop", "Phone", "Shirt",
                "Tablet", "Jeans", "Phone"
            ],
            "Quantity": [2, 3, 5, 1, 4, 2],
            "TotalAmount": [
                100000, 60000, 5000,
                50000, 8000, 40000
            ],
            "Status": [
                "Completed", "Completed", "Completed",
                "Cancelled", "Completed", "Completed"
            ],
            "OrderDate": [
                "2024-01-01", "2024-01-02",
                "2024-02-01", "2024-02-02",
                "2024-03-01", "2024-04-01"
            ]
        })

        self.context = understand_dataset(
            self.df, "Regression Sales Dataset"
        )

        clear_sql_cache()

    def tearDown(self):
        clear_sql_cache()

    def ask(self, question, **kwargs):
        with patch(
            "backend.conversation_engine.generate_response",
            side_effect=AssertionError("Unexpected LLM dependency")
        ):
            return ask_eclipse(
                question,
                df=self.df,
                context=self.context,
                **kwargs
            )

    def assert_rows(self, question, expected):
        result = self.ask(question)
        self.assertEqual(result["status"], "success")
        self.assertEqual(result["model"], "deterministic")
        self.assertEqual(result["result"]["rows"], expected)
        return result

    def test_01_record_count(self):
        self.assert_rows(
            "How many records are there?", [[6]]
        )

    def test_02_distinct_count(self):
        self.assert_rows(
            "How many distinct categories are there?", [[2]]
        )

    def test_03_filtered_sum(self):
        self.assert_rows(
            "Calculate the sum of TotalAmount "
            "for completed orders in Hyderabad",
            [[145000]]
        )

    def test_04_multiple_conditions(self):
        self.assert_rows(
            "Sum of Quantity where Category = "
            "Electronics and Status = Completed",
            [[7]]
        )

    def test_05_filtered_average(self):
        self.assert_rows(
            "Average Quantity where Category = Clothing",
            [[4.5]]
        )

    def test_06_case_insensitive_filter(self):
        self.assert_rows(
            "Count records where Status = completed",
            [[5]]
        )

    def test_07_monthly_analysis(self):
        self.assert_rows(
            "Show total Quantity by month using OrderDate",
            [
                ["2024-01", 5],
                ["2024-02", 6],
                ["2024-03", 4],
                ["2024-04", 2]
            ]
        )

    def test_08_quarterly_analysis(self):
        self.assert_rows(
            "Show total Quantity by quarter using OrderDate",
            [["2024-Q1", 15], ["2024-Q2", 2]]
        )

    def test_09_growth_calculation(self):
        self.assert_rows(
            "Calculate percentage growth in total Quantity "
            "from 2024-01 to 2024-02 using OrderDate",
            [[5, 6, 1, 20]]
        )

    def test_10_median(self):
        self.assert_rows(
            "Calculate median Quantity", [[2.5]]
        )

    def test_11_population_variance(self):
        result = self.ask(
            "Calculate population variance of Quantity"
        )

        self.assertEqual(result["status"], "success")

        actual = result["result"]["rows"][0][0]
        expected = self.df["Quantity"].var(ddof=0)

        self.assertTrue(
            math.isclose(actual, expected, rel_tol=1e-8)
        )

    def test_12_ranking(self):
        self.assert_rows(
            "Show top 1 cities by total Quantity",
            [[1, "Hyderabad", 9]]
        )

    def test_13_proactive_insights(self):
        result = self.ask(
            "Show total Quantity by Category"
        )
        self.assertEqual(result["status"], "success")
        self.assertIn("KEY INSIGHTS", result["answer"])

    def test_14_contextual_memory(self):
        dataset_id = "regression-memory"

        first = self.ask(
            "Calculate the sum of TotalAmount "
            "for completed orders in Hyderabad",
            dataset_id=dataset_id
        )

        history = [{
            "role": "assistant",
            "content": first["answer"],
            "analysis_context": {
                "status": "success",
                "intent": "analysis",
                "sql": first["sql"],
                "dataset_id": dataset_id
            }
        }]

        result = self.ask(
            "What about Mumbai?",
            history=history,
            dataset_id=dataset_id
        )

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["result"]["rows"], [[68000]])
        self.assertEqual(result["model"], "deterministic")

    def test_15_unknown_filter(self):
        result = self.ask(
            "Sum of Quantity where Category = Unknown"
        )
        self.assertEqual(result["status"], "clarify")

    def test_16_invalid_calendar_month(self):
        result = self.ask(
            "Count records for 2024-13 using OrderDate"
        )
        self.assertEqual(result["status"], "clarify")

    def test_17_ambiguous_variance(self):
        result = self.ask(
            "Calculate variance of Quantity"
        )
        self.assertEqual(result["status"], "clarify")

    def test_18_sql_security(self):
        for statement in [
            "DELETE FROM dataset",
            "DROP TABLE dataset",
            "SELECT * FROM sqlite_master",
            "SELECT load_extension('test')"
        ]:
            with self.subTest(sql=statement):
                with self.assertRaises((
                    SQLValidationError,
                    SQLExecutionError
                )):
                    execute_sql(self.df, statement)

    def test_19_cache_invalidation(self):
        query = "SELECT SUM(Quantity) FROM dataset"

        first = execute_sql(
            self.df, query, cache_key="regression-cache"
        )

        self.assertEqual(first["rows"], [[17]])

        self.df.loc[0, "Quantity"] = 10

        second = execute_sql(
            self.df, query, cache_key="regression-cache"
        )

        self.assertEqual(second["rows"], [[25]])

    def test_20_cache_isolation(self):
        query = "SELECT SUM(Quantity) FROM dataset"

        execute_sql(
            self.df, query, cache_key="dataset-a"
        )

        other = pd.DataFrame({"Quantity": [100, 200]})

        result = execute_sql(
            other, query, cache_key="dataset-b"
        )

        self.assertEqual(result["rows"], [[300]])

    def test_21_missing_aggregation(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "Calculate average Quantity",
                "SELECT SUM(Quantity) FROM dataset"
            )

    def test_22_unrequested_distinct_count_filter(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many distinct Product values are "
                "there in the entire dataset?",
                "SELECT COUNT(DISTINCT Product) "
                "FROM dataset WHERE Status = 'Completed'"
            )

    def test_23_unrequested_record_count_filter(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there in the "
                "entire dataset?",
                "SELECT COUNT(*) FROM dataset "
                "WHERE City = 'Mumbai'"
            )

    def test_24_incorrect_percentage_scope(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "What percentage of all records have "
                "Status equal to Completed?",
                "SELECT 100.0 * "
                "SUM(CASE WHEN Status = 'Completed' "
                "THEN 1 ELSE 0 END) "
                "/ NULLIF(COUNT(*), 0) FROM dataset "
                "WHERE City = 'Mumbai'"
            )

    def test_25_valid_percentage_scope(self):
        validate_analytical_completeness(
            "What percentage of all records have "
            "Status equal to Completed?",
            "SELECT 100.0 * "
            "SUM(CASE WHEN Status = 'Completed' "
            "THEN 1 ELSE 0 END) "
            "/ NULLIF(COUNT(*), 0) FROM dataset"
        )




    def test_26_implicit_record_count_scope(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(*) FROM dataset "
                "WHERE City = 'Delhi'"
            )

    def test_27_implicit_distinct_product_scope(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many distinct products were ordered?",
                "SELECT COUNT(DISTINCT Product) FROM dataset "
                "WHERE Status = 'Completed'"
            )

    def test_28_requested_filter_preserved(self):
        validate_analytical_completeness(
            "How many records have Status equal to Completed?",
            "SELECT COUNT(*) FROM dataset "
            "WHERE Status = 'Completed'"
        )

    def test_29_requested_distinct_filter_preserved(self):
        validate_analytical_completeness(
            "How many distinct products were ordered in Mumbai?",
            "SELECT COUNT(DISTINCT Product) FROM dataset "
            "WHERE City = 'Mumbai'"
        )

    def test_30_percentage_geographical_scope(self):
        validate_analytical_completeness(
            "What percentage of all orders in Hyderabad "
            "are completed?",
            "SELECT 100.0 * SUM(CASE WHEN "
            "Status = 'Completed' THEN 1 ELSE 0 END) "
            "/ NULLIF(COUNT(*), 0) FROM dataset "
            "WHERE City = 'Hyderabad'"
        )

    def test_31_percentage_unrequested_null_filter(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "What percentage of all orders are completed?",
                "SELECT 100.0 * SUM(CASE WHEN "
                "Status = 'Completed' THEN 1 ELSE 0 END) "
                "/ NULLIF(COUNT(*), 0) FROM dataset "
                "WHERE OrderID IS NOT NULL"
            )

    def test_32_contextual_filter_preserved(self):
        validate_analytical_completeness(
            "What about Mumbai?",
            "SELECT SUM(TotalAmount) FROM dataset "
            "WHERE City = 'Mumbai' AND Status = 'Completed'"
        )

    def test_33_unrequested_grouping(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(*) FROM dataset GROUP BY City"
            )

    def test_34_valid_whole_dataset_distinct_count(self):
        validate_analytical_completeness(
            "How many distinct Product values are "
            "there in the entire dataset?",
            "SELECT COUNT(DISTINCT Product) FROM dataset"
        )

    def test_35_valid_whole_dataset_record_count(self):
        validate_analytical_completeness(
            "How many records are there in the entire dataset?",
            "SELECT COUNT(*) FROM dataset"
        )




    def test_36_nested_filter_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(*) FROM "
                "(SELECT * FROM dataset "
                "WHERE Status = 'Completed') AS filtered"
            )

    def test_37_cte_filter_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many distinct products were ordered?",
                "WITH filtered AS "
                "(SELECT * FROM dataset "
                "WHERE Status = 'Completed') "
                "SELECT COUNT(DISTINCT Product) FROM filtered"
            )

    def test_38_conditional_count_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(CASE WHEN Status = 'Completed' "
                "THEN 1 END) FROM dataset"
            )

    def test_39_nullable_column_count_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(OrderID) FROM dataset"
            )

    def test_40_valid_count_constant(self):
        validate_analytical_completeness(
            "How many records are there?",
            "SELECT COUNT(1) AS total FROM dataset"
        )

    def test_41_distinct_conditional_count_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many distinct products were ordered?",
                "SELECT COUNT(DISTINCT CASE WHEN "
                "Status = 'Completed' THEN Product END) "
                "FROM dataset"
            )

    def test_42_unrequested_join_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "How many records are there?",
                "SELECT COUNT(*) FROM dataset AS a "
                "CROSS JOIN dataset AS b"
            )

    @patch("backend.conversation_engine.resolve_conditional_percentage", new=lambda *args, **kwargs: None)
    def test_43_sql_repair_integration(self):
        question = "What percentage of all orders are completed?"

        calculation = (
            "SELECT 100.0 * SUM(CASE WHEN "
            "Status = 'Completed' THEN 1 ELSE 0 END) "
            "/ NULLIF(COUNT(*), 0) FROM dataset"
        )

        invalid = {
            "action": "query",
            "sql": calculation + " WHERE City = 'Mumbai'",
            "message": ""
        }

        valid = {
            "action": "query",
            "sql": calculation,
            "message": ""
        }

        with patch(
            "backend.conversation_engine.generate_sql_plan",
            side_effect=[invalid, valid]
        ) as planner:

            result = self.ask(question)

        self.assertEqual(planner.call_count, 2)
        self.assertEqual(result["status"], "success")

        actual = result["result"]["rows"][0][0]

        self.assertTrue(
            math.isclose(actual, 100 * 5 / 6, rel_tol=1e-8)
        )

    @patch("backend.conversation_engine.resolve_conditional_percentage", new=lambda *args, **kwargs: None)
    def test_44_persistent_invalid_plan_rejected(self):
        invalid = {
            "action": "query",
            "sql": (
                "SELECT 100.0 * SUM(CASE WHEN "
                "Status = 'Completed' THEN 1 ELSE 0 END) "
                "/ NULLIF(COUNT(*), 0) FROM dataset "
                "WHERE City = 'Mumbai'"
            ),
            "message": ""
        }

        with patch(
            "backend.conversation_engine.generate_sql_plan",
            return_value=invalid
        ) as planner:

            result = self.ask(
                "What percentage of all orders are completed?"
            )

        self.assertGreaterEqual(planner.call_count, 2)
        self.assertNotEqual(result["status"], "success")
        self.assertFalse(result.get("result"))

    def test_45_nested_percentage_scope_rejected(self):
        with self.assertRaises(AnalyticalValidationError):
            validate_analytical_completeness(
                "What percentage of all orders are completed?",
                "SELECT 100.0 * SUM(CASE WHEN "
                "Status = 'Completed' THEN 1 ELSE 0 END) "
                "/ NULLIF(COUNT(*), 0) FROM "
                "(SELECT * FROM dataset "
                "WHERE City = 'Mumbai') AS filtered"
            )




class ConditionalPercentageTests(__import__("unittest").TestCase):

    def setUp(self):

        import pandas as pd

        from backend.dataset_engine import understand_dataset

        self.df = pd.DataFrame({
            "OrderID": [1, 2, 3, 4, 5],
            "OrderStatus": [
                "Delivered", "Delivered",
                "Shipped", "Cancelled", None
            ],
            "Department": [
                "IT", "HR", "IT", "Finance", "HR"
            ]
        })

        self.context = understand_dataset(
            self.df, "Percentage Regression"
        )

    def ask(self, question, df=None):

        from backend import conversation_engine as chat
        from backend.dataset_engine import understand_dataset

        data = self.df if df is None else df

        context = (
            self.context if df is None
            else understand_dataset(data, "Percentage Test")
        )

        with patch.object(
            chat,
            "generate_sql_plan",
            side_effect=AssertionError(
                "Unexpected general SQL planning"
            )
        ) as planner:

            result = chat.ask_eclipse(
                question,
                df=data,
                context=context
            )

        planner.assert_not_called()

        return result

    def assert_percentage(self, question, expected):

        result = self.ask(question)

        self.assertEqual(
            result.get("status"), "success", result
        )

        self.assertEqual(
            result.get("engine"), "deterministic"
        )

        self.assertAlmostEqual(
            result["result"]["rows"][0][0],
            expected
        )

    def test_01_explicit_percentage(self):

        self.assert_percentage(
            "What percentage of all records have "
            "OrderStatus equal to Delivered?",
            40.0
        )

    def test_02_case_insensitive_percentage(self):

        self.assert_percentage(
            "What percentage of all records have "
            "OrderStatus equal to delivered?",
            40.0
        )

    def test_03_cancelled_order_percentage(self):

        self.assert_percentage(
            "What percentage of all orders are Cancelled?",
            20.0
        )

    def test_04_natural_order_percentage(self):

        self.assert_percentage(
            "Percentage of Delivered orders",
            40.0
        )

    def test_05_cross_domain_percentage(self):

        self.assert_percentage(
            "What percentage of all records have "
            "Department equal to IT?",
            40.0
        )

    def test_06_explicit_where_percentage(self):

        self.assert_percentage(
            "Calculate the percentage of all rows "
            "where Department = HR",
            40.0
        )

    def test_07_unknown_category_clarification(self):

        result = self.ask(
            "What percentage of all records have "
            "OrderStatus equal to Completed?"
        )

        self.assertNotEqual(
            result.get("status"), "success"
        )

        answer = result.get("answer", "")

        self.assertIn("Completed", answer)
        self.assertIn("Delivered", answer)
        self.assertIn("0%", answer)

    def test_08_duplicate_order_identifiers(self):

        df = self.df.copy()

        df.loc[1, "OrderID"] = 1

        result = self.ask(
            "Percentage of Delivered orders",
            df=df
        )

        self.assertNotEqual(
            result.get("status"), "success"
        )

        self.assertIn(
            "distinct orders",
            result.get("answer", "")
        )

    def test_09_unknown_column_clarification(self):

        result = self.ask(
            "What percentage of all records have "
            "UnknownColumn equal to Delivered?"
        )

        self.assertNotEqual(
            result.get("status"), "success"
        )

        self.assertIn(
            "UnknownColumn",
            result.get("answer", "")
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
