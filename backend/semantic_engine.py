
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

def resolve_semantic_query(question, context):

    plan = resolve_entity_count(
        question,
        context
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
            f"{labels[0]}: "
            f"{display_value(columns[0], rows[0][0])}."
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

    return "\n".join(lines)