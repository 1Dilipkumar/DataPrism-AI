
"""Analytical completeness validation for DataPrism AI."""

from __future__ import annotations

import re

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError


# ---------------------------------------------------------
# ANALYTICAL VALIDATION ERROR
# ---------------------------------------------------------


class AnalyticalValidationError(ValueError):
    """Raised when SQL omits a requested analytical operation."""


# ---------------------------------------------------------
# QUESTION NORMALIZATION
# ---------------------------------------------------------


def normalize_question(question):

    return " ".join(
        str(question).casefold().split()
    )


# ---------------------------------------------------------
# ANALYTICAL REQUIREMENT DETECTION
# ---------------------------------------------------------


def detect_requirements(question):

    text = normalize_question(question)

    requirements = set()

    percentage_patterns = [
        r"\bwhat percentage\b",
        r"\bwhat percent\b",
        r"\bpercentage contribution\b",
        r"\bpercentage share\b",
        r"\bpercentage of (?:the )?total\b",
        r"\bpercent of (?:the )?total\b",
        r"\bshare of (?:the )?total\b",
        r"\bcontribution percentage\b",
        r"\bcontribution as a percentage\b",
        r"\bpercentage breakdown\b",
        r"\bpercentage change\b",
        r"\bpercentage growth\b",
        r"\bpercentage difference\b",
        r"\bas a percentage\b",
        r"\bin percentage terms\b",
    ]

    if any(
        re.search(pattern, text)
        for pattern in percentage_patterns
    ):
        requirements.add("percentage")

    if re.search(
        r"\b(?:average|mean)\b",
        text
    ):
        requirements.add("average")

    if re.search(
        r"\b(?:how many|number of|count of)\b",
        text
    ):
        requirements.add("count")

    if re.search(
        r"\b(?:distinct|unique)\b",
        text
    ) and "count" in requirements:
        requirements.add("distinct_count")

    if re.search(
        r"\b(?:highest to lowest|descending order|"
        r"sort descending)\b",
        text
    ):
        requirements.add("descending")

    if re.search(
        r"\b(?:lowest to highest|ascending order|"
        r"sort ascending)\b",
        text
    ):
        requirements.add("ascending")

    return requirements


# ---------------------------------------------------------
# SQL STRUCTURE INSPECTION
# ---------------------------------------------------------


def inspect_sql(sql):

    if not isinstance(sql, str) or not sql.strip():

        raise AnalyticalValidationError(
            "The analytical query is empty."
        )

    try:

        statements = sqlglot.parse(
            sql,
            read="sqlite"
        )

    except ParseError as error:

        raise AnalyticalValidationError(
            "The generated SQL could not be parsed."
        ) from error

    if len(statements) != 1 or statements[0] is None:

        raise AnalyticalValidationError(
            "Expected exactly one analytical SQL statement."
        )

    return statements[0]


# ---------------------------------------------------------
# PERCENTAGE CALCULATION DETECTION
# ---------------------------------------------------------


def is_hundred(node):

    if not isinstance(node, exp.Literal):
        return False

    if node.is_string:
        return False

    try:

        return float(node.this) == 100.0

    except (TypeError, ValueError):

        return False


def contains_percentage_calculation(tree):

    # Detect common percentage expressions such as:
    #
    # 100.0 * SUM(amount) / total
    # SUM(amount) / total * 100
    # ROUND(100.0 * COUNT(*) / total, 2)

    for division in tree.find_all(exp.Div):

        for multiplication in division.find_all(exp.Mul):

            if (
                is_hundred(multiplication.this)
                or is_hundred(multiplication.expression)
            ):
                return True

    for multiplication in tree.find_all(exp.Mul):

        if not (
            is_hundred(multiplication.this)
            or is_hundred(multiplication.expression)
        ):
            continue

        if multiplication.find(exp.Div) is not None:
            return True

    return False


# ---------------------------------------------------------
# DISTINCT COUNT DETECTION
# ---------------------------------------------------------


def contains_distinct_count(tree):

    for count in tree.find_all(exp.Count):

        if count.find(exp.Distinct) is not None:
            return True

    return False


# ---------------------------------------------------------
# SORTING DIRECTION DETECTION
# ---------------------------------------------------------


def contains_sort_direction(tree, descending):

    order = tree.args.get("order")

    if order is None:
        return False

    for expression in order.expressions:

        if isinstance(expression, exp.Ordered):

            actual_direction = bool(
                expression.args.get("desc")
            )

            if actual_direction == descending:
                return True

    return False


# ---------------------------------------------------------
# ANALYTICAL COMPLETENESS VALIDATION
# ---------------------------------------------------------


def validate_analytical_completeness(question, sql):

    requirements = detect_requirements(question)

    tree = inspect_sql(sql)

    missing = []

    if "percentage" in requirements:

        if not contains_percentage_calculation(tree):

            missing.append(
                "The user explicitly requested a percentage. "
                "Include the requested percentage calculation "
                "in the returned results. Use the appropriate "
                "numerator and denominator, multiply by 100.0, "
                "and protect against division by zero using "
                "NULLIF where appropriate. Do not omit the "
                "original requested metrics."
            )

    if "average" in requirements:

        if tree.find(exp.Avg) is None:

            missing.append(
                "The user requested an average. "
                "Include the appropriate AVG calculation."
            )

    if "count" in requirements:

        if tree.find(exp.Count) is None:

            missing.append(
                "The user requested a count. "
                "Include the appropriate COUNT calculation."
            )

    if "distinct_count" in requirements:

        if not contains_distinct_count(tree):

            missing.append(
                "The user requested a distinct or unique "
                "entity count. Use COUNT(DISTINCT column) "
                "with the correct identifier."
            )

    if "descending" in requirements:

        if not contains_sort_direction(
            tree,
            descending=True
        ):

            missing.append(
                "The user requested descending sorting. "
                "Include the appropriate ORDER BY DESC."
            )

    if "ascending" in requirements:

        if not contains_sort_direction(
            tree,
            descending=False
        ):

            missing.append(
                "The user requested ascending sorting. "
                "Include the appropriate ORDER BY ASC."
            )

    if missing:

        raise AnalyticalValidationError(
            "Analytical completeness check failed. "
            + " ".join(missing)
        )

    return {
        "status": "passed",
        "requirements": sorted(requirements),
    }
