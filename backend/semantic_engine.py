
"""Deterministic semantic intelligence for DataPrism AI."""

from __future__ import annotations

import re

import pandas as pd


# ---------------------------------------------------------
# SEMANTIC ENTITY DEFINITIONS
# ---------------------------------------------------------

ENTITY_ROLES = {
    "employee": "employee_id",
    "student": "student_id",
    "patient": "patient_id",
    "order": "order_id",
    "account": "account_id",
}

METRIC_ROLES = {
    "salary": ("salary",),
    "income": ("salary",),
    "revenue": ("revenue",),
    "sales": ("revenue",),
    "profit": ("profit",),
    "expense": ("expense",),
    "expenses": ("expense",),
    "quantity": ("quantity",),
    "inventory": ("inventory",),
    "marks": ("score",),
    "score": ("score",),
    "attendance": ("attendance",),
    "impressions": ("impressions",),
    "clicks": ("clicks",),
    "conversions": ("conversions",),
    "medical cost": ("medical_cost",),
    "transaction total": ("transaction_total",),
}


# ---------------------------------------------------------
# NORMALIZATION AND COLUMN MATCHING
# ---------------------------------------------------------

def normalize_text(value):

    value = re.sub(
        r"([a-z0-9])([A-Z])",
        r"\1 \2",
        str(value)
    )

    value = re.sub(
        r"[^a-z0-9]+",
        " ",
        value.casefold()
    )

    return " ".join(value.split())


def contains_phrase(text, phrase):

    return bool(
        re.search(
            r"\b" + re.escape(phrase) + r"\b",
            text
        )
    )


def quote_identifier(column):

    return '"' + str(column).replace('"', '""') + '"'


def find_semantic_columns(context, roles):

    return [
        column
        for column in context["schema"]
        if any(
            item["role"] in roles
            for item in column["semantic_roles"]
        )
    ]


def find_named_columns(question, context):

    normalized = normalize_text(question)

    matches = []

    for column in context["schema"]:

        name = normalize_text(
            column["column_name"]
        )

        if name and contains_phrase(normalized, name):

            matches.append(column)

    return matches


# ---------------------------------------------------------
# QUERY PLAN STRUCTURE
# ---------------------------------------------------------

def query_plan(sql):

    return {
        "action": "query",
        "sql": sql,
        "message": "",
        "source": "deterministic",
    }


def clarify_plan(message):

    return {
        "action": "clarify",
        "sql": None,
        "message": message,
        "source": "deterministic",
    }


def unavailable_plan(message):

    return {
        "action": "unanswerable",
        "sql": None,
        "message": message,
        "source": "deterministic",
    }


# ---------------------------------------------------------
# ENTITY COUNTING
# ---------------------------------------------------------

def resolve_entity_count(question, context):

    text = normalize_text(question)

    pattern = (
        r"(?:how many|count|number of)\s+"
        r"(?:(?:distinct|unique|total)\s+)?"
        r"(employees?|students?|patients?|orders?|accounts?)"
        r"(?:\s+(?:are there|in total|in the dataset))?$"
    )

    match = re.fullmatch(pattern, text)

    if not match:
        return None

    entity = match.group(1).rstrip("s")

    role = ENTITY_ROLES.get(entity)

    if not role:
        return None

    columns = find_semantic_columns(
        context,
        {role}
    )

    if not columns:

        return unavailable_plan(
            f"I could not identify a recognized {entity} "
            f"identifier in this dataset. Please specify "
            f"which column uniquely identifies each {entity}."
        )

    if len(columns) > 1:

        names = ", ".join(
            c["column_name"] for c in columns
        )

        return clarify_plan(
            f"Multiple possible {entity} identifiers "
            f"were detected: {names}. "
            "Which column should I use?"
        )

    column = columns[0]["column_name"]

    sql = (
        f"SELECT COUNT(DISTINCT "
        f"{quote_identifier(column)}) "
        f'AS "Distinct {entity}s" FROM dataset'
    )

    return query_plan(sql)


# ---------------------------------------------------------
# SIMPLE RECORD COUNTING
# ---------------------------------------------------------

def resolve_record_count(question):

    text = normalize_text(question)

    if re.fullmatch(
        r"(?:how many|count|number of)\s+"
        r"(?:total\s+)?(?:rows|records)"
        r"(?:\s+(?:are there|in the dataset))?",
        text
    ):

        return query_plan(
            'SELECT COUNT(*) AS "Total records" '
            'FROM dataset'
        )

    return None


# ---------------------------------------------------------
# SIMPLE NUMERICAL AGGREGATIONS
# ---------------------------------------------------------

def resolve_aggregation(question, context):

    text = normalize_text(question)

    pattern = (
        r"^(?:what is|whats|calculate|show|find|give me)?"
        r"\s*(?:the\s+)?"
        r"(average|mean|sum|total|minimum|maximum|min|max)"
        r"\s+(?:of\s+)?(?:the\s+)?(.+)$"
    )

    match = re.fullmatch(pattern, text)

    if not match:
        return None

    operation = match.group(1)
    target = match.group(2).strip()

    # Complex questions go to the AI planner.
    if any(
        contains_phrase(target, word)
        for word in {
            "by", "where", "for", "during",
            "between", "excluding", "including",
            "and", "per", "last", "this",
            "each", "from"
        }
    ):

        return None

    operation_map = {
        "average": "AVG",
        "mean": "AVG",
        "sum": "SUM",
        "total": "SUM",
        "minimum": "MIN",
        "maximum": "MAX",
        "min": "MIN",
        "max": "MAX",
    }

    # Prefer an exact column-name match.
    candidates = [
        column
        for column in context["schema"]
        if normalize_text(
            column["column_name"]
        ) == target
    ]

    # Resolve recognized business concepts.
    if not candidates:

        semantic_target = re.sub(
            r"^(?:company|employee|monthly|annual)\s+",
            "",
            target
        )

        roles = METRIC_ROLES.get(semantic_target)

        if roles:

            candidates = find_semantic_columns(
                context,
                set(roles)
            )

            if not candidates:

                return unavailable_plan(
                    f"I could not identify a column "
                    f"representing {target} in this dataset. "
                    "Please specify the relevant column "
                    "or provide the required data."
                )

            # Do not assume a reporting period.
            if target.startswith(
                ("monthly ", "annual ")
            ):

                return clarify_plan(
                    "Please confirm which column "
                    "represents the requested reporting period."
                )

    if not candidates:
        return None

    if len(candidates) > 1:

        names = ", ".join(
            c["column_name"] for c in candidates
        )

        return clarify_plan(
            f"Multiple relevant columns were found: "
            f"{names}. Which should I use?"
        )

    column = candidates[0]

    name = column["column_name"]

    if column["analytical_role"] != "measure_candidate":

        return clarify_plan(
            f'"{name}" is not classified as a numerical '
            "measure. Please confirm its meaning."
        )

    if column["structural_type"] != "numeric":

        return clarify_plan(
            f'"{name}" is not stored as a confirmed '
            "numeric column. Review its data type first."
        )

    if column["requires_review"]:

        return clarify_plan(
            f'"{name}" requires semantic or data-quality '
            "review before this calculation."
        )

    function = operation_map[operation]

    if function == "SUM":

        non_additive_roles = {
            "salary", "balance", "inventory",
            "unit_price", "score", "attendance",
            "tenure", "age", "discount",
        }

        roles = {
            item["role"]
            for item in column["semantic_roles"]
        }

        if roles.intersection(non_additive_roles):

            return clarify_plan(
                f"Please confirm that summing {name} "
                "is meaningful across these records."
            )

    sql = (
        f"SELECT {function}("
        f"{quote_identifier(name)}) "
        f"AS {quote_identifier(operation.title() + ' ' + name)} "
        f"FROM dataset"
    )

    return query_plan(sql)


# ---------------------------------------------------------
# DETERMINISTIC QUERY ROUTER
# ---------------------------------------------------------

def resolve_named_distinct_count(question, context):

    text = normalize_text(question)

    match = re.fullmatch(
        r"(?:how many|count|number of)\s+"
        r"(?:distinct|unique)\s+(.+?)"
        r"(?:\s+(?:are there|in total|in the dataset))?",
        text
    )

    if not match:
        return None

    target = match.group(1)
    candidates = []

    for column in context["schema"]:

        name = normalize_text(column["column_name"])

        plural = (
            name[:-1] + "ies"
            if name.endswith("y")
            else name + "s"
        )

        variants = {
            name,
            plural,
            name + " values",
            plural + " values",
        }

        if name and target in variants:
            candidates.append(column)

    if not candidates:
        return None

    if len(candidates) > 1:

        names = ", ".join(
            c["column_name"] for c in candidates
        )

        return clarify_plan(
            f"Multiple matching columns were found: {names}. "
            "Which column should I use?"
        )

    name = candidates[0]["column_name"]

    sql = (
        f"SELECT COUNT(DISTINCT {quote_identifier(name)}) "
        f"AS {quote_identifier('Distinct ' + name)} "
        "FROM dataset"
    )

    return query_plan(sql)


def resolve_semantic_query(question, context):

    plan = resolve_entity_count(
        question,
        context
    )

    if plan is not None:
        return plan

    plan = resolve_named_distinct_count(
        question, context
    )

    if plan is not None:
        return plan

    plan = resolve_record_count(question)

    if plan is not None:
        return plan

    plan = resolve_aggregation(
        question,
        context
    )

    if plan is not None:
        return plan

    # Complex analytical questions fall back to the LLM.
    return None


# ---------------------------------------------------------
# VERIFIED RESULT FORMATTING
# ---------------------------------------------------------

def format_value(value):

    if value is None:
        return "Not available"

    if isinstance(value, bool):
        return str(value)

    if isinstance(value, int):
        return f"{value:,}"

    if isinstance(value, float):

        if value.is_integer():
            return f"{int(value):,}"

        return f"{value:,.4f}".rstrip("0").rstrip(".")

    return str(value)


def generate_verified_insights(result):

    import math
    from sqlglot import parse_one, exp

    columns = result.get("columns", [])
    rows = result.get("rows", [])

    if (
        result.get("truncated")
        or len(columns) != 2
        or not 2 <= len(rows) <= 100
    ):
        return []

    try:
        query = parse_one(result.get("sql", ""), read="sqlite")

        if not isinstance(query, exp.Select):
            return []

        if query.args.get("group") is None:
            return []

        if any(
            query.args.get(key) is not None
            for key in ("limit", "offset", "having")
        ):
            return []

        if len(query.expressions) != 2:
            return []

        metric = query.expressions[1]

        if isinstance(metric, exp.Alias):
            metric = metric.this

        if not isinstance(
            metric,
            (exp.Sum, exp.Avg, exp.Count, exp.Min, exp.Max)
        ):
            return []

    except Exception:
        return []

    values = []

    for row in rows:

        if len(row) != 2 or row[0] is None:
            return []

        label, value = row

        if (
            not isinstance(value, (int, float))
            or isinstance(value, bool)
            or not math.isfinite(value)
        ):
            return []

        values.append((str(label), value))

    if len({label for label, _ in values}) != len(values):
        return []

    highest = max(v for _, v in values)
    lowest = min(v for _, v in values)

    if highest == lowest:
        return [
            f"All {len(values)} returned groups have "
            f"the same value of {format_value(highest)}."
        ]

    leaders = [k for k, v in values if v == highest]
    lowest_groups = [k for k, v in values if v == lowest]

    insights = []

    if len(leaders) == 1:
        insights.append(
            f"{leaders[0]} has the highest returned "
            f"value at {format_value(highest)}."
        )
    else:
        insights.append(
            f"{len(leaders)} groups share the highest "
            f"value of {format_value(highest)}."
        )

    if len(lowest_groups) == 1:
        insights.append(
            f"{lowest_groups[0]} has the lowest returned "
            f"value at {format_value(lowest)}."
        )

    insights.append(
        "The difference between the highest and lowest "
        f"values is {format_value(highest - lowest)}."
    )

    if (
        isinstance(metric, (exp.Sum, exp.Count))
        and metric.find(exp.Distinct) is None
        and all(v >= 0 for _, v in values)
        and len(leaders) == 1
    ):
        total = sum(v for _, v in values)

        if total > 0 and math.isfinite(total):
            insights.append(
                f"{leaders[0]} represents "
                f"{highest / total * 100:.2f}% "
                "of the sum of the returned group values."
            )

    return insights


def format_verified_results(result):

    import re

    columns = result["columns"]
    rows = result["rows"]

    def friendly_label(column):

        label = str(column).replace("_", " ")

        label = re.sub(
            r"(?<=[a-z0-9])(?=[A-Z])",
            " ",
            label
        )

        label = re.sub(
            r"\b(\w+)(?:\s+\1\b)+",
            r"\1",
            label,
            flags=re.IGNORECASE
        )

        return " ".join(label.split())

    def display_value(column, value):

        formatted = format_value(value)

        if value is not None and "%" in str(column):
            return f"{formatted}%"

        return formatted

    def describe_scalar(column, value):

        from sqlglot import parse_one, exp

        label = friendly_label(column)
        formatted = display_value(column, value)

        if value is None:
            return (
                "The query returned no value (NULL) "
                "for this calculation."
            )

        try:
            query = parse_one(
                result.get("sql", ""),
                read="sqlite"
            )

            expression = query.expressions[0]

            if isinstance(expression, exp.Alias):
                expression = expression.this

            # Recognize explicitly calculated percentages.
            percentage_label = bool(re.search(
                r"\b(?:percentage|percent|pct)\b",
                label,
                flags=re.IGNORECASE
            ))

            scaled = any(
                isinstance(part, exp.Literal)
                and part.is_number
                and part.this in {"100", "100.0"}
                for multiplication in expression.walk()
                if isinstance(multiplication, exp.Mul)
                for part in (
                    multiplication.this,
                    multiplication.expression
                )
            )

            has_division = any(
                isinstance(part, exp.Div)
                for part in expression.walk()
            )

            if (
                percentage_label
                and scaled
                and has_division
                and isinstance(value, (int, float))
            ):
                return (
                    f"The calculated {label.lower()} "
                    f"is {format_value(value)}%."
                )

            target = expression.this

            if isinstance(expression, exp.Count):

                if isinstance(target, exp.Star):
                    return f"The query counted {formatted} records."

                if isinstance(target, exp.Distinct):
                    if (
                        len(target.expressions) == 1
                        and isinstance(
                            target.expressions[0], exp.Column
                        )
                    ):
                        name = friendly_label(
                            target.expressions[0].name
                        )
                        return (
                            f"There are {formatted} distinct "
                            f"non-null values in {name}."
                        )

                if isinstance(target, exp.Column):
                    return (
                        f"The count of non-null values in "
                        f"{friendly_label(target.name)} "
                        f"is {formatted}."
                    )

            operations = (
                (exp.Avg, "average"),
                (exp.Sum, "sum"),
                (exp.Min, "minimum"),
                (exp.Max, "maximum"),
            )

            for expression_type, operation in operations:

                if isinstance(expression, expression_type):

                    while isinstance(target, exp.Cast):
                        target = target.this

                    if isinstance(target, exp.Column):
                        name = friendly_label(target.name)
                        return (
                            f"The {operation} of {name} "
                            f"is {formatted}."
                        )

                    return (
                        f"The calculated {operation} "
                        f"is {formatted}."
                    )

        except Exception:
            pass

        return f"The result for {label} is {formatted}."

    if not rows:

        return (
            "The analysis completed successfully, "
            "but no matching records were found."
        )

    labels = [
        friendly_label(column)
        for column in columns
    ]

    lines = []

    # Single calculated value.
    if len(rows) == 1 and len(columns) == 1:

        lines.append(
            describe_scalar(columns[0], rows[0][0])
        )

    # Single record with multiple calculated values.
    elif len(rows) == 1:

        row = rows[0]

        lines.append(
            "The analysis returned the following result:"
        )

        lines.append("")

        for column, label, value in zip(
            columns, labels, row
        ):

            lines.append(
                f"- {label}: "
                f"{display_value(column, value)}"
            )

    # Multiple records.
    else:

        lines.append(
            "Here is the breakdown based on your dataset:"
        )

        lines.append("")

        for index, row in enumerate(rows[:10], start=1):

            values = [
                f"{label}: {display_value(column, value)}"
                for column, label, value in zip(
                    columns, labels, row
                )
            ]

            lines.append(
                f"{index}. " + " | ".join(values)
            )

        if len(rows) > 10:

            lines.append(
                f"\nShowing 10 of "
                f"{result['returned_rows']} returned records."
            )

    if result.get("truncated"):

        lines.append(
            "\nThe query result exceeded the display limit."
        )

    insights = generate_verified_insights(result)

    if insights:
        lines.extend(["", "KEY INSIGHTS"])

        for insight in insights:
            lines.append("- " + insight)

    return "\n".join(lines)