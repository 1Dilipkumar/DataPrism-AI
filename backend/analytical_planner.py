
"""Advanced deterministic analytical planning for DataPrism AI."""

from __future__ import annotations

import re

from backend.semantic_engine import (
    normalize_text,
    contains_phrase,
    quote_identifier,
    query_plan,
    clarify_plan,
    METRIC_ROLES,
)


# ---------------------------------------------------------
# SEMANTIC ALIASES
# ---------------------------------------------------------

METRIC_ALIASES = {
    **METRIC_ROLES,
    "transaction amount": ("transaction_total",),
    "transaction value": ("transaction_total",),
    "transaction total": ("transaction_total",),
    "total amount": ("transaction_total", "amount"),
    "sales amount": ("revenue",),
    "shipping cost": ("shipping_cost",),
    "advertising spend": ("ad_spend",),
    "ad spend": ("ad_spend",),
    "cost": ("cost",),
    "discount": ("discount",),
    "tax": ("tax",),
    "tenure": ("tenure",),
}

DIMENSION_ALIASES = {
    "category": ("category",),
    "department": ("department",),
    "product": ("product",),
    "country": ("country",),
    "state": ("state",),
    "city": ("city",),
    "region": ("region",),
    "brand": ("brand",),
    "campaign": ("campaign",),
    "supplier": ("supplier",),
    "warehouse": ("warehouse",),
    "subject": ("subject",),
    "hospital": ("hospital",),
    "status": ("status",),
    "job role": ("job_role",),
}

NON_ADDITIVE_ROLES = {
    "salary",
    "balance",
    "inventory",
    "unit_price",
    "score",
    "attendance",
    "tenure",
    "age",
    "discount",
}


# ---------------------------------------------------------
# COLUMN RESOLUTION
# ---------------------------------------------------------

def column_roles(column):

    return {
        item.get("role") if isinstance(item, dict) else item
        for item in column.get("semantic_roles", [])
    }


def phrase_matches(text, phrase):

    phrase = normalize_text(phrase)

    if not phrase:
        return False

    variants = {phrase, phrase + "s"}

    if phrase.endswith("y"):
        variants.add(phrase[:-1] + "ies")

    return any(
        contains_phrase(text, variant)
        for variant in variants
    )


def resolve_columns(text, columns, aliases):

    direct_matches = [
        column
        for column in columns
        if phrase_matches(
            text,
            column["column_name"]
        )
    ]

    if direct_matches:
        return direct_matches

    matched_roles = set()

    for phrase, roles in aliases.items():

        if phrase_matches(text, phrase):
            matched_roles.update(roles)

    return [
        column
        for column in columns
        if column_roles(column).intersection(matched_roles)
    ]


def get_measure_columns(schema):

    eligible = []

    for column in schema:

        if column.get("structural_type") != "numeric":
            continue

        if column.get("analytical_role") != "measure_candidate":
            continue

        roles = column_roles(column)

        if column.get("requires_review", False):

            semantic_roles = column.get("semantic_roles", [])

            # Permit numerical amounts whose review flag
            # reflects semantic uncertainty only.
            if (
                len(semantic_roles) != 1
                or roles not in (
                    {"amount"},
                    {"transaction_total"},
                )
            ):
                continue

        eligible.append(column)

    return eligible


def get_dimension_columns(schema):

    return [
        column
        for column in schema
        if column.get("analytical_role") in {
            "dimension",
            "dimension_candidate",
        }
        and not column.get("requires_review", False)
    ]


# ---------------------------------------------------------
# ANALYTICAL INTENT
# ---------------------------------------------------------

def detect_aggregation(text):

    operations = {
        "AVG": r"\b(?:average|mean)\b",
        "SUM": r"\b(?:total|sum|combined)\b",
        "MIN": r"\b(?:minimum|min)\b",
        "MAX": r"\b(?:maximum|max)\b",
    }

    matches = [
        operation
        for operation, pattern in operations.items()
        if re.search(pattern, text)
    ]

    if len(matches) == 1:
        return matches[0]

    return None


def detect_percentage(text):

    return bool(
        re.search(
            r"\b(?:what percentage|what percent|"
            r"percentage contribution|percentage share|"
            r"percentage of|percent of|share of|"
            r"contribution percentage|"
            r"contribution as a percentage|"
            r"percentage breakdown)\b",
            text
        )
    )


def detect_ranking(text):

    top = re.search(
        r"\btop\s+(\d+)\b",
        text
    )

    bottom = re.search(
        r"\bbottom\s+(\d+)\b",
        text
    )

    if top and bottom:
        return None, None

    if top:
        return "DESC", min(max(int(top.group(1)), 1), 100)

    if bottom:
        return "ASC", min(max(int(bottom.group(1)), 1), 100)

    if re.search(
        r"\b(?:performed the best|performed best|"
        r"best performing|top performing|"
        r"highest performing|highest total|"
        r"largest total)\b",
        text
    ):
        return "DESC", 1

    if re.search(
        r"\b(?:performed the worst|performed worst|"
        r"worst performing|lowest performing|"
        r"lowest total|smallest total)\b",
        text
    ):
        return "ASC", 1

    if re.search(
        r"\b(?:highest to lowest|descending order|"
        r"sort descending)\b",
        text
    ):
        return "DESC", None

    if re.search(
        r"\b(?:lowest to highest|ascending order|"
        r"sort ascending)\b",
        text
    ):
        return "ASC", None

    return None, None


# ---------------------------------------------------------
# SCOPE AND COMPLEXITY PROTECTION
# ---------------------------------------------------------

def unsupported_scope(text):

    # Remove recognized sorting phrases before
    # checking for unsupported analytical filters.
    text = re.sub(
        r"\b(?:sorted\s+)?(?:from\s+)?"
        r"(?:highest to lowest|lowest to highest)\b",
        "",
        text
    )

    patterns = [
        r"\b(?:where|excluding|including|between|"
        r"during|before|after|since|except|"
        r"filtered|filter|only|within)\b",

        r"\b(?:last|previous|current|this|next)\s+"
        r"(?:year|month|quarter|week|day)\b",

        r"\b(?:growth|change|difference|trend|"
        r"forecast|predict|median|variance|"
        r"correlation|distinct|unique|ratio)\b",

        r"\b(?:for|from|in)\b",

        r"\b(?:how many|number of|count of)\b",

        r"\b(?:20\d{2}|19\d{2})\b",
    ]

    return any(
        re.search(pattern, text)
        for pattern in patterns
    )


def previous_user_question(history):

    for item in reversed(history or []):

        if not isinstance(item, dict):
            continue

        if item.get("role") == "user":

            content = item.get("content", "")

            if isinstance(content, str):
                return normalize_text(content)

    return ""


# ---------------------------------------------------------
# ADVANCED ANALYTICAL PLANNER
# ---------------------------------------------------------

def resolve_advanced_query(question, context, history=None):

    text = normalize_text(question)

    schema = context.get("schema", [])

    percentage = detect_percentage(text)

    direction, limit = detect_ranking(text)

    grouped = bool(
        re.search(r"\b(?:by|each|per)\b", text)
    )

    if not (percentage or direction or grouped):
        return None

    if unsupported_scope(text):
        return None

    # Do not confuse percentage change with contribution.
    if percentage and not re.search(
        r"\b(?:contribut\w*|share|breakdown|of the total|"
        r"of total)\b",
        text
    ):
        return None

    follow_up = bool(
        re.search(
            r"\b(?:these|those|them|their|it)\b",
            text
        )
    )

    prior_text = ""

    if follow_up:

        prior_text = previous_user_question(history)

        # Avoid silently dropping filters from earlier requests.
        if not prior_text or unsupported_scope(prior_text):
            return None

        if not re.search(r"\bby\b", prior_text):
            return None

        _, prior_limit = detect_ranking(prior_text)

        if prior_limit is not None:
            return None

    measures = get_measure_columns(schema)
    dimensions = get_dimension_columns(schema)

    metric_matches = resolve_columns(
        text,
        measures,
        METRIC_ALIASES
    )

    dimension_matches = resolve_columns(
        text,
        dimensions,
        DIMENSION_ALIASES
    )

    if not metric_matches and prior_text:

        metric_matches = resolve_columns(
            prior_text,
            measures,
            METRIC_ALIASES
        )

    if not dimension_matches and prior_text:

        dimension_matches = resolve_columns(
            prior_text,
            dimensions,
            DIMENSION_ALIASES
        )

    if len(metric_matches) != 1:
        return None

    if len(dimension_matches) != 1:
        return None

    metric = metric_matches[0]
    dimension = dimension_matches[0]

    operation = detect_aggregation(text)

    if operation is None and prior_text:
        operation = detect_aggregation(prior_text)

    if operation is None:
        return None

    if percentage and operation != "SUM":
        return None

    if operation == "SUM":

        if column_roles(metric).intersection(
            NON_ADDITIVE_ROLES
        ):
            return clarify_plan(
                f"Please confirm whether summing "
                f"{metric['column_name']} across records "
                "is meaningful."
            )

    # Avoid silently omitting additional requested operations.
    operations_found = sum(
        bool(re.search(pattern, text))
        for pattern in [
            r"\b(?:average|mean)\b",
            r"\b(?:total|sum|combined)\b",
            r"\b(?:minimum|min)\b",
            r"\b(?:maximum|max)\b",
        ]
    )

    if operations_found > 1:
        return None

    metric_name = metric["column_name"]
    dimension_name = dimension["column_name"]

    metric_sql = quote_identifier(metric_name)
    dimension_sql = quote_identifier(dimension_name)

    aggregate_sql = f"{operation}({metric_sql})"

    label = {
        "SUM": "Total",
        "AVG": "Average",
        "MIN": "Minimum",
        "MAX": "Maximum",
    }[operation]

    aggregate_alias = quote_identifier(
        f"{label} {metric_name}"
    )

    selections = [
        dimension_sql,
        f"{aggregate_sql} AS {aggregate_alias}",
    ]

    if percentage:

        selections.append(
            "ROUND("
            f"100.0 * {aggregate_sql} / "
            f"NULLIF((SELECT SUM({metric_sql}) "
            "FROM dataset), 0), 2"
            ') AS "Contribution (%)"'
        )

    sql = (
        "SELECT "
        + ", ".join(selections)
        + f" FROM dataset GROUP BY {dimension_sql}"
    )

    if direction:

        sql += (
            f" ORDER BY {aggregate_alias} {direction}, "
            f"{dimension_sql} ASC"
        )

    if limit is not None:
        sql += f" LIMIT {limit}"

    plan = query_plan(sql)

    plan["source"] = "advanced_deterministic"

    return plan
