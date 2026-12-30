"""Security and concurrency regression tests for DataPrism AI."""

import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import pandas as pd

from backend.sql_engine import (
    execute_sql,
    clear_sql_cache,
    SQLValidationError,
    SQLExecutionError,
)

from backend.conversation_engine import ask_eclipse
from backend.dataset_engine import understand_dataset


class SecurityConcurrencyTests(unittest.TestCase):

    def setUp(self):

        self.df = pd.DataFrame({
            "OrderID": [1, 2, 3, 4],
            "City": ["Hyderabad", "Mumbai", "Delhi", "Hyderabad"],
            "Quantity": [10, 20, 30, 40]
        })

        clear_sql_cache()

    def tearDown(self):
        clear_sql_cache()

    def assert_blocked(self, statement):

        with self.assertRaises((
            SQLValidationError,
            SQLExecutionError
        )):

            execute_sql(self.df, statement)

    def test_01_write_operations_blocked(self):

        for statement in [
            "DELETE FROM dataset",
            "UPDATE dataset SET Quantity = 0",
            "INSERT INTO dataset VALUES (5, 'Delhi', 10)",
            "DROP TABLE dataset",
            "ALTER TABLE dataset ADD COLUMN Extra TEXT",
            "CREATE TABLE unauthorized (id INTEGER)"
        ]:

            with self.subTest(sql=statement):
                self.assert_blocked(statement)

    def test_02_multiple_statements_blocked(self):

        self.assert_blocked(
            "SELECT * FROM dataset; DELETE FROM dataset"
        )

    def test_03_external_database_blocked(self):

        self.assert_blocked(
            "ATTACH DATABASE ':memory:' AS external"
        )

    def test_04_system_metadata_blocked(self):

        self.assert_blocked(
            "SELECT * FROM sqlite_master"
        )

    def test_05_pragma_blocked(self):

        self.assert_blocked("PRAGMA database_list")

    def test_06_extension_loading_blocked(self):

        self.assert_blocked(
            "SELECT load_extension('unauthorized')"
        )

    def test_07_unknown_table_blocked(self):

        self.assert_blocked(
            "SELECT * FROM unauthorized"
        )

    def test_08_unknown_column_blocked(self):

        self.assert_blocked(
            'SELECT "InventedColumn" FROM dataset'
        )

    def test_09_result_size_limit(self):

        df = pd.DataFrame({
            "Quantity": list(range(1200))
        })

        result = execute_sql(
            df,
            "SELECT Quantity FROM dataset ORDER BY Quantity"
        )

        self.assertLessEqual(len(result["rows"]), 500)
        self.assertTrue(result["truncated"])

    def test_10_failed_query_recovery(self):

        self.assert_blocked(
            "SELECT MissingColumn FROM dataset"
        )

        result = execute_sql(
            self.df,
            "SELECT SUM(Quantity) FROM dataset"
        )

        self.assertEqual(result["rows"], [[100]])

    def test_11_concurrent_same_dataset(self):

        def worker(index):

            result = execute_sql(
                self.df,
                "SELECT SUM(Quantity) FROM dataset",
                cache_key="shared-dataset"
            )

            return result["rows"]

        with ThreadPoolExecutor(max_workers=4) as pool:

            results = list(pool.map(worker, range(24)))

        self.assertEqual(
            results,
            [[[100]]] * 24
        )

    def test_12_concurrent_dataset_isolation(self):

        def worker(index):

            df = pd.DataFrame({
                "Quantity": [index, index * 2]
            })

            result = execute_sql(
                df,
                "SELECT SUM(Quantity) FROM dataset",
                cache_key=f"isolated-{index % 4}"
            )

            return result["rows"][0][0]

        with ThreadPoolExecutor(max_workers=4) as pool:

            results = list(pool.map(worker, range(1, 25)))

        self.assertEqual(
            results,
            [i * 3 for i in range(1, 25)]
        )

    def test_13_concurrent_failure_isolation(self):

        def worker(index):

            if index % 2 == 0:

                try:

                    execute_sql(
                        self.df,
                        "SELECT MissingColumn FROM dataset",
                        cache_key="failure-isolation"
                    )

                    return False

                except (SQLValidationError, SQLExecutionError):

                    return True

            result = execute_sql(
                self.df,
                "SELECT SUM(Quantity) FROM dataset",
                cache_key="failure-isolation"
            )

            return result["rows"] == [[100]]

        with ThreadPoolExecutor(max_workers=4) as pool:

            results = list(pool.map(worker, range(24)))

        self.assertTrue(all(results))

    def test_14_concurrent_cache_clear(self):

        def worker(index):

            if index % 3 == 0:
                clear_sql_cache()

            result = execute_sql(
                self.df,
                "SELECT SUM(Quantity) FROM dataset",
                cache_key="clear-race"
            )

            return result["rows"]

        with ThreadPoolExecutor(max_workers=4) as pool:

            results = list(pool.map(worker, range(24)))

        self.assertEqual(results, [[[100]]] * 24)

    def test_15_conversation_dataset_isolation(self):

        context = understand_dataset(
            self.df, "Security regression dataset"
        )

        history = [{
            "role": "assistant",
            "content": "Previous analytical result",
            "analysis_context": {
                "status": "success",
                "intent": "analysis",
                "sql": (
                    "SELECT SUM(Quantity) FROM dataset "
                    "WHERE City = 'Hyderabad'"
                ),
                "dataset_id": "another-dataset"
            }
        }]

        with patch(
            "backend.conversation_engine.generate_response",
            side_effect=AssertionError(
                "Unexpected LLM dependency"
            )
        ):

            result = ask_eclipse(
                "What about Mumbai?",
                df=self.df,
                context=context,
                dataset_id="current-dataset",
                history=history
            )

        self.assertEqual(result["status"], "clarify")
        self.assertFalse(result.get("result"))

    def test_16_concurrent_analysis_preserves_data(self):

        original = self.df.copy(deep=True)

        def worker(index):

            return execute_sql(
                self.df,
                "SELECT AVG(Quantity) FROM dataset",
                cache_key="immutable-dataset"
            )["rows"]

        with ThreadPoolExecutor(max_workers=4) as pool:

            results = list(pool.map(worker, range(24)))

        self.assertEqual(results, [[[25]]] * 24)

        pd.testing.assert_frame_equal(self.df, original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
