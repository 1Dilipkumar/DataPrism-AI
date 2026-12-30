
"""Adaptive analytics engine for DataPrism AI."""

from __future__ import annotations

import math
import pandas as pd

from backend.dataset_engine import (
    understand_dataset,
    readable_name,
)


# ---------------------------------------------------------
# SAFE NUMERIC UTILITIES
# ---------------------------------------------------------

def safe_number(value):

    try:
        result = float(value)

        if math.isfinite(result):
            return round(result, 4)

    except (ValueError, TypeError, OverflowError):
        pass

    return None


def numeric_values(df, column):

    return pd.to_numeric(
        df[column],
        errors="coerce"
    ).replace(
        [float("inf"), float("-inf")],
        float("nan")
    )


def find_role(context, role):

    matches = []

    for column in context["schema"]:

        if any(
            item["role"] == role
            for item in column["semantic_roles"]
        ):
            matches.append(column["column_name"])

    # Avoid silently selecting ambiguous columns.
    return matches[0] if len(matches) == 1 else None


# ---------------------------------------------------------
# KPI GENERATION
# ---------------------------------------------------------

def make_kpi(
    key,
    label,
    value,
    column=None,
    calculation=None,
):

    return {
        "id": key,
        "label": label,
        "value": value,
        "source_column": column,
        "calculation": calculation,
    }


def numeric_kpi(
    df,
    column,
    key,
    label,
    operation="sum",
):

    if not column:
        return None

    values = numeric_values(df, column)

    # Do not silently ignore invalid non-null values.
    if values.notna().sum() != df[column].notna().sum():
        return None

    if not values.notna().any():
        return None

    if operation == "sum":
        value = values.sum(min_count=1)

    elif operation == "mean":
        value = values.mean()

    else:
        return None

    value = safe_number(value)

    if value is None:
        return None

    return make_kpi(
        key,
        label,
        value,
        column,
        operation
    )


def distinct_kpi(df, column, key, label):

    if not column:
        return None

    return make_kpi(
        key,
        label,
        int(df[column].nunique(dropna=True)),
        column,
        "count_distinct"
    )


# ---------------------------------------------------------
# DOMAIN-SPECIFIC METRICS
# ---------------------------------------------------------

DOMAIN_METRICS = {

    "Sales": [
        ("transaction_total", "Transaction total", "sum"),
        ("revenue", "Reported revenue", "sum"),
        ("order_id", "Distinct orders", "distinct"),
        ("quantity", "Total quantity", "sum"),
        ("customer", "Distinct customer values", "distinct"),
    ],

    "Human Resources": [
        ("employee_id", "Distinct employees", "distinct"),
        ("salary", "Average reported salary", "mean"),
        ("department", "Departments", "distinct"),
        ("tenure", "Average reported tenure", "mean"),
    ],

    "Finance": [
        ("profit", "Average reported profit", "mean"),
        ("expense", "Average reported expenses", "mean"),
        ("balance", "Average reported balance", "mean"),
        ("account_id", "Distinct accounts", "distinct"),
    ],

    "Education": [
        ("student_id", "Distinct students", "distinct"),
        ("score", "Average reported score", "mean"),
        ("attendance", "Average reported attendance", "mean"),
        ("subject", "Subjects", "distinct"),
    ],

    "Healthcare": [
        ("patient_id", "Distinct patients", "distinct"),
        ("diagnosis", "Distinct diagnoses", "distinct"),
        ("medical_cost", "Average reported medical cost", "mean"),
        ("hospital", "Hospitals", "distinct"),
    ],

    "Marketing": [
        ("campaign", "Distinct campaigns", "distinct"),
        ("impressions", "Total impressions", "sum"),
        ("clicks", "Total clicks", "sum"),
        ("conversions", "Total conversions", "sum"),
    ],

    "Supply Chain": [
        ("supplier", "Distinct suppliers", "distinct"),
        ("warehouse", "Warehouses", "distinct"),
        ("inventory", "Average reported inventory", "mean"),
        ("shipment", "Distinct shipments", "distinct"),
    ],
}


def generate_kpis(df, context):

    domain = context["domain"]["domain"]

    kpis = [
        make_kpi(
            "records",
            "Total records",
            int(len(df)),
            calculation="count_rows"
        )
    ]

    for role, label, operation in DOMAIN_METRICS.get(
        domain, []
    ):

        column = find_role(context, role)

        if operation == "distinct":

            metric = distinct_kpi(
                df, column, role, label
            )

        else:

            metric = numeric_kpi(
                df, column, role, label, operation
            )

        if metric is not None:
            kpis.append(metric)

    # General analytics fallback.

    if len(kpis) < 4:

        kpis.append(
            make_kpi(
                "columns",
                "Dataset columns",
                int(len(df.columns))
            )
        )

        kpis.append(
            make_kpi(
                "completeness",
                "Data completeness (%)",
                context["overview"]["completeness_percentage"]
            )
        )

        kpis.append(
            make_kpi(
                "missing",
                "Missing cells",
                context["overview"]["missing_cells"]
            )
        )

    return kpis[:6]


# ---------------------------------------------------------
# CHART GENERATION
# ---------------------------------------------------------

def category_chart(df, column, limit=10):

    counts = (
        df[column]
        .dropna()
        .astype(str)
        .value_counts()
        .head(limit)
    )

    if counts.empty:
        return None

    return {
        "id": f"category_{column}",
        "type": "bar",
        "title": f"Records by {readable_name(column)}",
        "x_label": readable_name(column),
        "y_label": "Record count",
        "source_columns": [column],
        "data": [
            {
                "label": str(label),
                "value": int(value)
            }
            for label, value in counts.items()
        ],
    }


def measure_chart(df, column, bins=10):

    values = numeric_values(df, column).dropna()

    if len(values) < 2:
        return None

    if values.nunique() < 2:
        return None

    counts = pd.cut(
        values,
        bins=bins,
        duplicates="drop"
    ).value_counts().sort_index()

    return {
        "id": f"distribution_{column}",
        "type": "histogram",
        "title": f"{readable_name(column)} distribution",
        "x_label": readable_name(column),
        "y_label": "Record count",
        "source_columns": [column],
        "data": [
            {
                "label": str(interval),
                "value": int(count)
            }
            for interval, count in counts.items()
        ],
    }


def grouped_measure_chart(df, dimension, measure):

    values = numeric_values(df, measure)

    if values.notna().sum() != df[measure].notna().sum():
        return None

    work = pd.DataFrame({
        "category": df[dimension],
        "value": values,
    }).dropna()

    if work.empty:
        return None

    grouped = (
        work.groupby("category")["value"]
        .mean()
        .sort_values(ascending=False)
        .head(10)
    )

    return {
        "id": f"grouped_{dimension}_{measure}",
        "type": "bar",
        "title": (
            f"Average {readable_name(measure)} "
            f"by {readable_name(dimension)}"
        ),
        "x_label": readable_name(dimension),
        "y_label": f"Average {readable_name(measure)}",
        "source_columns": [dimension, measure],
        "data": [
            {
                "label": str(label),
                "value": safe_number(value)
            }
            for label, value in grouped.items()
        ],
    }


def temporal_chart(df, column):

    # Only use confirmed datetime columns.
    if not pd.api.types.is_datetime64_any_dtype(
        df[column]
    ):
        return None

    dates = df[column].dropna()

    if dates.empty:
        return None

    counts = (
        dates.dt.strftime("%Y-%m")
        .value_counts()
        .sort_index()
        .tail(60)
    )

    return {
        "id": f"trend_{column}",
        "type": "line",
        "title": f"Record trend by {readable_name(column)}",
        "x_label": "Month",
        "y_label": "Record count",
        "source_columns": [column],
        "data": [
            {
                "label": str(month),
                "value": int(count)
            }
            for month, count in counts.items()
        ],
    }


# ---------------------------------------------------------
# DYNAMIC FILTERS
# ---------------------------------------------------------

def generate_filters(df, context):

    filters = []

    for column in context["schema"]:

        name = column["column_name"]
        role = column["analytical_role"]
        unique = column["unique_count"]

        sensitive_roles = {
            "email", "phone", "patient_name",
            "employee_name", "student_name",
            "customer", "diagnosis", "gender",
            "age", "salary"
        }

        semantic_roles = {
            item["role"]
            for item in column["semantic_roles"]
        }

        if semantic_roles.intersection(sensitive_roles):
            continue

        if role == "dimension" and 1 < unique <= 30:

            options = sorted(
                df[name]
                .dropna()
                .astype(str)
                .unique()
                .tolist()
            )

            filters.append({
                "column": name,
                "label": readable_name(name),
                "type": "multiselect",
                "options": options,
            })

        elif (
            role == "temporal"
            and pd.api.types.is_datetime64_any_dtype(
                df[name]
            )
        ):

            dates = df[name].dropna()

            if not dates.empty:

                filters.append({
                    "column": name,
                    "label": readable_name(name),
                    "type": "date_range",
                    "minimum": dates.min().isoformat(),
                    "maximum": dates.max().isoformat(),
                })

    return filters[:10]


# ---------------------------------------------------------
# AI QUESTION SUGGESTIONS
# ---------------------------------------------------------

def generate_questions(context):

    questions = [
        "What are the key characteristics of this dataset?",
        "What data quality issues should I investigate?",
    ]

    dimensions = context["dimensions"]
    measures = context["measures"]

    if dimensions:

        questions.append(
            f"Show the record distribution by {dimensions[0]}."
        )

    if measures:

        questions.append(
            f"What is the average {measures[0]}?"
        )

    if dimensions and measures:

        questions.append(
            f"Compare average {measures[0]} "
            f"across {dimensions[0]}."
        )

    return questions


# ---------------------------------------------------------
# COMPLETE DASHBOARD GENERATOR
# ---------------------------------------------------------

def generate_dashboard(
    df: pd.DataFrame,
    dataset_name="Untitled Dataset",
):

    if df.columns.duplicated().any():

        raise ValueError(
            "Duplicate column names must be resolved first."
        )

    context = understand_dataset(df, dataset_name)

    charts = []

    dimensions = [
        c["column_name"]
        for c in context["schema"]
        if c["analytical_role"] == "dimension"
        and 1 < c["unique_count"] <= 50
    ]

    measures = [
        c["column_name"]
        for c in context["schema"]
        if c["analytical_role"] == "measure_candidate"
        and c["structural_type"] == "numeric"
    ]

    for column in context["date_columns"][:2]:

        chart = temporal_chart(df, column)

        if chart:
            charts.append(chart)

    for dimension in dimensions[:3]:

        chart = category_chart(df, dimension)

        if chart:
            charts.append(chart)

    for measure in measures[:2]:

        chart = measure_chart(df, measure)

        if chart:
            charts.append(chart)

    if dimensions and measures:

        chart = grouped_measure_chart(
            df,
            dimensions[0],
            measures[0]
        )

        if chart:
            charts.append(chart)

    domain = context["domain"]["domain"]

    return {
        "dataset_name": dataset_name,
        "domain": domain,
        "dashboard_title": f"{domain} Intelligence",
        "domain_confidence": context["domain"]["confidence"],
        "kpis": generate_kpis(df, context),
        "charts": charts[:8],
        "filters": generate_filters(df, context),
        "suggested_questions": generate_questions(context),
        "overview": context["overview"],
        "warnings": context["warnings"],
        "requires_domain_confirmation": (
            context["domain"]["requires_confirmation"]
        ),
    }

# =========================================================
# ADVANCED ANALYTICS INTELLIGENCE INTEGRATION
# =========================================================

from backend.analytics_intelligence import enhance_dashboard


_base_generate_dashboard = generate_dashboard


def generate_dashboard(
    df: pd.DataFrame,
    dataset_name="Untitled Dataset",
):

    base_dashboard = _base_generate_dashboard(
        df,
        dataset_name,
    )

    context = understand_dataset(
        df,
        dataset_name,
    )

    return enhance_dashboard(
        df,
        context,
        base_dashboard,
    )
