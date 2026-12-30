
"""Read-only SQL intelligence engine for DataPrism AI."""

from __future__ import annotations

import json
import sqlite3
import math
import statistics
import time

import pandas as pd
import sqlglot

from sqlglot import exp


MAX_RESULT_ROWS = 500
MAX_QUERY_LENGTH = 15000
MAX_QUERY_SECONDS = 10
MAX_SQL_OPERATIONS = 20_000_000


class SQLValidationError(Exception):
    """Raised when a SQL query is invalid or unsafe."""
    pass


class SQLExecutionError(Exception):
    """Raised when a validated query cannot execute."""
    pass


# ---------------------------------------------------------
# ALLOWED SQL FUNCTIONS
# ---------------------------------------------------------

ALLOWED_FUNCTIONS = {
    "dp_median",
    "dp_var_pop",
    "dp_var_samp",
    "dp_stddev_pop",
    "dp_stddev_samp",
    "count",
    "sum",
    "avg",
    "min",
    "max",
    "round",
    "abs",
    "coalesce",
    "nullif",
    "ifnull",
    "lower",
    "upper",
    "trim",
    "ltrim",
    "rtrim",
    "length",
    "substr",
    "substring",
    "replace",
    "typeof",
    "date",
    "datetime",
    "strftime",
    "julianday",
    "total",
    "row_number",
    "rank",
    "dense_rank",
    "lag",
    "lead",
    "first_value",
    "last_value",
}


# ---------------------------------------------------------
# SQL VALIDATION
# ---------------------------------------------------------

def validate_sql(sql):

    if not isinstance(sql, str) or not sql.strip():
        raise SQLValidationError("SQL query is empty.")

    if len(sql) > MAX_QUERY_LENGTH:
        raise SQLValidationError("SQL query is too long.")

    try:

        statements = sqlglot.parse(
            sql,
            read="sqlite"
        )

    except sqlglot.errors.ParseError as error:

        raise SQLValidationError(
            f"Invalid SQL syntax: {error}"
        ) from error

    if len(statements) != 1:

        raise SQLValidationError(
            "Only one SQL statement is permitted."
        )

    statement = statements[0]

    if not isinstance(statement, exp.Query):

        raise SQLValidationError(
            "Only read-only analytical queries are allowed."
        )

    forbidden_nodes = {
        "Insert",
        "Update",
        "Delete",
        "Drop",
        "Create",
        "Alter",
        "Command",
        "Attach",
        "Detach",
        "Pragma",
        "Transaction",
        "Merge",
        "Copy",
        "Into",
    }

    for node in statement.walk():

        if type(node).__name__ in forbidden_nodes:

            raise SQLValidationError(
                "Unsafe SQL operation detected."
            )

    cte_names = {
        cte.alias_or_name.casefold()
        for cte in statement.find_all(exp.CTE)
    }

    for table in statement.find_all(exp.Table):

        if table.db or table.catalog:

            raise SQLValidationError(
                "External databases are not permitted."
            )

        if not isinstance(table.this, exp.Identifier):

            raise SQLValidationError(
                "Table functions are not permitted."
            )

        if table.name.casefold() not in (
            {"dataset"} | cte_names
        ):

            raise SQLValidationError(
                f"Unknown table: {table.name}"
            )

    return statement.sql(dialect="sqlite")


# ---------------------------------------------------------
# DATABASE SECURITY
# ---------------------------------------------------------


def sql_authorizer(
    action,
    argument1,
    argument2,
    database_name,
    trigger_name,
):

    if action == sqlite3.SQLITE_SELECT:
        return sqlite3.SQLITE_OK

    if action == sqlite3.SQLITE_READ:

        if not argument1:
            return sqlite3.SQLITE_DENY

        if argument1.casefold() != "dataset":
            return sqlite3.SQLITE_DENY

        # Standard column-level read access.
        if database_name == "main":
            return sqlite3.SQLITE_OK

        # SQLite special authorization for COUNT(*)
        # and other table-level reads without a column.
        if (
            database_name is None
            and argument2 == ""
        ):
            return sqlite3.SQLITE_OK

        return sqlite3.SQLITE_DENY

    if action == sqlite3.SQLITE_FUNCTION:

        function_name = (
            argument2 or argument1 or ""
        ).casefold()

        if function_name in ALLOWED_FUNCTIONS:
            return sqlite3.SQLITE_OK

        return sqlite3.SQLITE_DENY

    return sqlite3.SQLITE_DENY



# ---------------------------------------------------------
# SAFE QUERY EXECUTION
# ---------------------------------------------------------

# ---------------------------------------------------------
# VERIFIED STATISTICAL AGGREGATES
# ---------------------------------------------------------

class MedianAggregate:

    def __init__(self):
        self.values = []

    def step(self, value):

        if value is None:
            return

        if not isinstance(value, (int, float)):
            raise ValueError("Numeric input required.")

        if not math.isfinite(value):
            raise ValueError("Finite numeric input required.")

        if len(self.values) >= 250000:
            raise ValueError("Statistical input limit exceeded.")

        self.values.append(value)

    def finalize(self):

        if not self.values:
            return None

        result = statistics.median(self.values)

        if not math.isfinite(result):
            raise ValueError("Statistical result overflow.")

        return result


class VarianceAggregate:

    sample = False
    standard_deviation = False

    def __init__(self):
        self.count = 0
        self.mean = 0.0
        self.m2 = 0.0

    def step(self, value):

        if value is None:
            return

        if not isinstance(value, (int, float)):
            raise ValueError("Numeric input required.")

        value = float(value)

        if not math.isfinite(value):
            raise ValueError("Finite numeric input required.")

        self.count += 1

        delta = value - self.mean
        self.mean += delta / self.count
        self.m2 += delta * (value - self.mean)

    def finalize(self):

        divisor = self.count - int(self.sample)

        if divisor <= 0:
            return None

        result = max(self.m2 / divisor, 0.0)

        if not math.isfinite(result):
            raise ValueError("Statistical result overflow.")

        if self.standard_deviation:
            return math.sqrt(result)

        return result


class SampleVarianceAggregate(VarianceAggregate):
    sample = True


class PopulationStdDevAggregate(VarianceAggregate):
    standard_deviation = True


class SampleStdDevAggregate(VarianceAggregate):
    sample = True
    standard_deviation = True


def register_statistical_functions(connection):

    functions = {
        "dp_median": MedianAggregate,
        "dp_var_pop": VarianceAggregate,
        "dp_var_samp": SampleVarianceAggregate,
        "dp_stddev_pop": PopulationStdDevAggregate,
        "dp_stddev_samp": SampleStdDevAggregate,
    }

    for name, aggregate in functions.items():
        connection.create_aggregate(name, 1, aggregate)


def execute_sql(df: pd.DataFrame, sql: str):

    if not isinstance(df, pd.DataFrame):
        raise ValueError("A pandas DataFrame is required.")

    if len(df.columns) == 0:
        raise ValueError("Dataset contains no columns.")

    column_names = [
        str(column) for column in df.columns
    ]

    normalized_names = [
        column.casefold() for column in column_names
    ]

    if len(set(normalized_names)) != len(column_names):

        raise SQLValidationError(
            "Duplicate column names must be resolved."
        )

    if any(
        not name.strip() or "\x00" in name
        for name in column_names
    ):

        raise SQLValidationError(
            "Invalid dataset column name."
        )

    validated_sql = validate_sql(sql)

    connection = sqlite3.connect(":memory:")

    started_at = time.monotonic()

    try:

        working_df = df.copy(deep=False)
        working_df.columns = column_names

        working_df.to_sql(
            "dataset",
            connection,
            index=False,
            if_exists="fail",
            chunksize=1000,
        )

        connection.setconfig(sqlite3.SQLITE_DBCONFIG_DQS_DML, False)
        connection.setconfig(sqlite3.SQLITE_DBCONFIG_DQS_DDL, False)
        
        register_statistical_functions(connection)

        connection.execute("PRAGMA query_only = ON")
        connection.set_authorizer(sql_authorizer)

        deadline = time.monotonic() + MAX_QUERY_SECONDS

        operations = 0

        def progress_handler():

            nonlocal operations

            operations += 1000

            if operations >= MAX_SQL_OPERATIONS:
                return 1

            if time.monotonic() > deadline:
                return 1

            return 0

        connection.set_progress_handler(
            progress_handler,
            1000
        )

        # SQLite validates actual table and column references.
        connection.execute(
            "EXPLAIN QUERY PLAN " + validated_sql
        ).fetchall()

        cursor = connection.execute(validated_sql)

        columns = [
            item[0] for item in cursor.description
        ]

        rows = cursor.fetchmany(MAX_RESULT_ROWS + 1)

        truncated = len(rows) > MAX_RESULT_ROWS

        rows = rows[:MAX_RESULT_ROWS]

        result_df = pd.DataFrame(
            rows,
            columns=columns
        )

        safe_rows = json.loads(
            result_df.to_json(
                orient="values",
                date_format="iso"
            )
        )

        return {
            "status": "success",
            "sql": validated_sql,
            "columns": columns,
            "rows": safe_rows,
            "returned_rows": len(safe_rows),
            "truncated": truncated,
            "execution_time_ms": round(
                (time.monotonic() - started_at) * 1000,
                2
            ),
        }

    except sqlite3.Error as error:

        message = str(error)

        if "interrupted" in message.lower():

            raise SQLExecutionError(
                "Query exceeded its execution limits."
            ) from error

        raise SQLExecutionError(message) from error

    finally:

        connection.close()
