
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

    if re.search(
        r"\b(?:sum of|calculate the sum|calculate sum)\b",
        text
    ):
        requirements.add("sum")

    if re.search(
        r"\b(?:minimum|smallest value)\b",
        text
    ):
        requirements.add("minimum")

    if re.search(
        r"\b(?:maximum|largest value)\b",
        text
    ):
        requirements.add("maximum")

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



def validate_dataset_scope(question, tree, simple_select):
    """Protect clearly requested whole-dataset calculations."""

    text = normalize_question(question).rstrip("?!.")

    scope = (
        r"(?:in|across) (?:the )?"
        r"(?:entire|whole|full) dataset"
    )

    count_patterns = [
        r"how many (?:records|rows) "
        r"(?:are there|exist)(?: " + scope + r")?",

        r"how many (?:distinct|unique) "
        r"[\w]+(?: values)? "
        r"(?:are there|exist)(?: " + scope + r")?",

        r"how many (?:distinct|unique) "
        r"products were ordered",

        r"count (?:all )?(?:records|rows)",

        r"(?:count|number) of all (?:records|rows)",

        r"how many (?:records|rows) "
        + scope
    ]

    full_dataset_count = any(
        re.fullmatch(pattern, text)
        for pattern in count_patterns
    )

    full_dataset_percentage = bool(
        re.match(
            r"^(?:what (?:percentage|percent)|"
            r"calculate the percentage) of all "
            r"(?:records|rows|orders|transactions|"
            r"employees|students|patients|customers) "
            r"(?:are|were|have|had)\b",
            text
        )
    )

    if not (
        full_dataset_count
        or full_dataset_percentage
    ):
        return


    # Clearly requested whole-dataset scalar calculations
    # must not hide restrictions inside nested SQL.

    if (
        not simple_select
        or tree.find(exp.CTE) is not None
        or tree.args.get("joins")
    ):
        raise AnalyticalValidationError(
            "Use a direct SELECT against dataset for "
            "this whole-dataset calculation. Avoid "
            "nested queries, CTEs and joins that could "
            "change the requested population."
        )

    tables = list(tree.find_all(exp.Table))

    if (
        len(tables) != 1
        or tables[0].name.casefold() != "dataset"
    ):
        raise AnalyticalValidationError(
            "Calculate directly against the dataset table."
        )

    if any(
        tree.args.get(key) is not None
        for key in ("limit", "offset")
    ):
        raise AnalyticalValidationError(
            "Do not limit the requested whole-dataset "
            "scalar result."
        )

    if full_dataset_count:

        distinct_requested = bool(
            re.search(r"\b(?:distinct|unique)\b", text)
        )

        expressions = tree.expressions

        if len(expressions) != 1:
            raise AnalyticalValidationError(
                "Return the requested scalar count."
            )

        expression = expressions[0]

        if isinstance(expression, exp.Alias):
            expression = expression.this

        if not isinstance(expression, exp.Count):
            raise AnalyticalValidationError(
                "Return a direct COUNT calculation."
            )

        argument = expression.this

        if distinct_requested:

            valid = (
                isinstance(argument, exp.Distinct)
                and len(argument.expressions) == 1
                and isinstance(
                    argument.expressions[0], exp.Column
                )
            )

        else:

            valid = (
                isinstance(argument, exp.Star)
                or (
                    isinstance(argument, exp.Literal)
                    and not argument.is_string
                    and argument.this == "1"
                )
            )

        if not valid:
            raise AnalyticalValidationError(
                "Use COUNT(*) for all records or "
                "COUNT(DISTINCT column) for unique "
                "values. Do not introduce hidden "
                "conditional or null-sensitive counts."
            )


    if tree.args.get("where") is not None:

        if full_dataset_percentage:
            raise AnalyticalValidationError(
                "The user requested a percentage of all "
                "records. A shared WHERE filter changes "
                "the denominator. Use a conditional "
                "numerator and the full requested "
                "population as denominator."
            )

        raise AnalyticalValidationError(
            "The user requested a whole-dataset count. "
            "Remove unrequested WHERE filters and "
            "calculate over the complete dataset."
        )

    if any(
        tree.args.get(key) is not None
        for key in ("group", "having", "qualify")
    ):

        raise AnalyticalValidationError(
            "The user requested a whole-dataset scalar "
            "calculation, not a restricted or grouped result."
        )


def validate_analytical_completeness(question, sql):

    requirements = detect_requirements(question)

    tree = inspect_sql(sql)

    # For simple SELECT queries, validate the returned
    # expressions rather than unrelated WHERE or HAVING
    # calculations. Preserve compatibility with complex
    # queries containing CTEs or nested SELECT statements.
    simple_select = (
        isinstance(tree, exp.Select)
        and not any(
            isinstance(node, exp.Select) and node is not tree
            for node in tree.walk()
        )
    )

    validate_dataset_scope(
        question, tree, simple_select
    )

    search_tree = (
        exp.Tuple(
            expressions=[
                expression.copy()
                for expression in tree.expressions
            ]
        )
        if simple_select
        else tree
    )

    missing = []

    if "percentage" in requirements:

        if not contains_percentage_calculation(search_tree):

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

        if search_tree.find(exp.Avg) is None:

            missing.append(
                "The user requested an average. "
                "Include the appropriate AVG calculation."
            )

    if "count" in requirements:

        if search_tree.find(exp.Count) is None:

            missing.append(
                "The user requested a count. "
                "Include the appropriate COUNT calculation."
            )

    if "distinct_count" in requirements:

        if not contains_distinct_count(search_tree):

            missing.append(
                "The user requested a distinct or unique "
                "entity count. Use COUNT(DISTINCT column) "
                "with the correct identifier."
            )

    aggregate_requirements = {
        "sum": (exp.Sum, "SUM"),
        "minimum": (exp.Min, "MIN"),
        "maximum": (exp.Max, "MAX"),
    }

    for requirement, (expression_type, function) in (
        aggregate_requirements.items()
    ):
        if requirement in requirements:
            if search_tree.find(expression_type) is None:
                missing.append(
                    f"The user requested {requirement}. "
                    f"Return the appropriate {function} calculation."
                )

    # The primary ordering must match an explicitly
    # requested single sorting direction.
    sorting = requirements.intersection({
        "ascending", "descending"
    })

    if len(sorting) == 1:

        order = tree.args.get("order")

        expected_descending = "descending" in sorting

        if (
            order is None
            or not order.expressions
            or bool(
                order.expressions[0].args.get("desc")
            ) != expected_descending
        ):
            missing.append(
                "The primary ORDER BY expression must "
                "match the requested sorting direction."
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
