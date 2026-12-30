
"""Advanced adaptive analytics intelligence for DataPrism AI."""

from __future__ import annotations

import math

import pandas as pd

from backend.dataset_engine import readable_name


# =========================================================
# DOMAIN INTELLIGENCE CONFIGURATION
# =========================================================

DOMAIN_PROFILES = {

    "Sales": {
        "dimensions": [
            "category",
            "brand",
            "product",
            "country",
            "region",
            "state",
            "city",
            "status",
        ],
        "measures": [
            "transaction_total",
            "revenue",
            "quantity",
            "unit_price",
            "discount",
            "shipping_cost",
        ],
        "additive": [
            "transaction_total",
            "revenue",
            "quantity",
            "shipping_cost",
        ],
    },

    "Human Resources": {
        "dimensions": [
            "department",
            "job_role",
            "attrition",
            "region",
            "status",
        ],
        "measures": [
            "salary",
            "tenure",
        ],
        "additive": [],
    },

    "Finance": {
        "dimensions": [
            "category",
            "region",
            "country",
            "status",
        ],
        "measures": [
            "profit",
            "revenue",
            "expense",
            "balance",
            "cash_flow",
            "budget",
        ],
        "additive": [],
    },

    "Education": {
        "dimensions": [
            "subject",
            "grade",
            "exam_result",
            "category",
        ],
        "measures": [
            "score",
            "attendance",
        ],
        "additive": [],
    },

    "Healthcare": {
        "dimensions": [
            "hospital",
            "treatment",
            "status",
            "region",
        ],
        "measures": [
            "medical_cost",
        ],
        "additive": [],
    },

    "Marketing": {
        "dimensions": [
            "campaign",
            "category",
            "region",
            "country",
        ],
        "measures": [
            "conversions",
            "ad_spend",
            "clicks",
            "impressions",
            "leads",
        ],
        "additive": [
            "conversions",
            "ad_spend",
            "clicks",
            "impressions",
            "leads",
        ],
    },

    "Supply Chain": {
        "dimensions": [
            "supplier",
            "warehouse",
            "category",
            "region",
            "status",
        ],
        "measures": [
            "inventory",
            "lead_time",
            "shipping_cost",
            "quantity",
        ],
        "additive": [
            "shipping_cost",
            "quantity",
        ],
    },

}


SENSITIVE_ROLES = {
    "email",
    "phone",
    "employee_name",
    "patient_name",
    "student_name",
    "customer",
    "diagnosis",
    "gender",
    "age",
}


IDENTIFIER_ROLES = {
    "identifier",
    "employee_id",
    "patient_id",
    "student_id",
    "order_id",
    "account_id",
}


# =========================================================
# SAFE UTILITIES
# =========================================================

def safe_number(value):

    try:

        number = float(value)

        if math.isfinite(number):

            return round(number, 4)

    except (TypeError, ValueError, OverflowError):

        pass

    return None


def get_roles(column):

    roles = set()

    for item in column.get("semantic_roles", []):

        if isinstance(item, dict):

            role = item.get("role")

        else:

            role = item

        if role:

            roles.add(role)

    return roles


def get_domain(context):

    domain = context.get("domain", {})

    if isinstance(domain, dict):

        return domain.get("domain", "General")

    return str(domain)


def get_profile(context):

    return DOMAIN_PROFILES.get(
        get_domain(context),
        {
            "dimensions": [
                "category",
                "country",
                "region",
                "status",
            ],
            "measures": [],
            "additive": [],
        },
    )


def numeric_values(df, column):

    values = pd.to_numeric(
        df[column],
        errors="coerce",
    ).replace(
        [float("inf"), float("-inf")],
        float("nan"),
    )

    return values


def verified_numeric_values(df, column):

    values = numeric_values(df, column)

    original_non_null = int(
        df[column].notna().sum()
    )

    valid_non_null = int(
        values.notna().sum()
    )

    if original_non_null != valid_non_null:

        return None

    if not valid_non_null:

        return None

    return values


def is_identifier(column):

    roles = get_roles(column)

    name = column.get(
        "normalized_name",
        column.get("column_name", ""),
    )

    name = str(name).lower().replace(" ", "_")

    return (
        bool(roles.intersection(IDENTIFIER_ROLES))
        or column.get("analytical_role") == "identifier"
        or name == "id"
        or name.endswith("_id")
        or name.endswith("id")
    )


def measure_is_eligible(column):

    if column.get("structural_type") != "numeric":

        return False

    if column.get("analytical_role") != "measure_candidate":

        return False

    if is_identifier(column):

        return False

    roles = get_roles(column)

    if roles.intersection(SENSITIVE_ROLES):

        return False

    if column.get("requires_review"):

        # Permit a single explicit reported amount role.
        # Do not reinterpret it as accounting revenue.

        if roles not in (
            {"transaction_total"},
            {"amount"},
        ):

            return False

    return True


# =========================================================
# SEMANTIC RANKING
# =========================================================

def rank_dimensions(context):

    profile = get_profile(context)

    priorities = profile["dimensions"]

    ranked = []

    for column in context.get("schema", []):

        if column.get("analytical_role") != "dimension":

            continue

        if column.get("requires_review"):

            continue

        if is_identifier(column):

            continue

        roles = get_roles(column)

        if roles.intersection(SENSITIVE_ROLES):

            continue

        unique = column.get("unique_count", 0)

        if not 1 < unique <= 50:

            continue

        score = 0

        for index, role in enumerate(priorities):

            if role in roles:

                score += (
                    len(priorities) - index
                ) * 20

        if 2 <= unique <= 15:

            score += 15

        elif unique <= 30:

            score += 8

        missing = column.get(
            "missing_percentage", 0
        )

        score -= float(missing)

        ranked.append((score, column))

    ranked.sort(
        key=lambda item: item[0],
        reverse=True,
    )

    return [
        column for _, column in ranked
    ]


def rank_measures(context):

    profile = get_profile(context)

    priorities = profile["measures"]

    ranked = []

    for column in context.get("schema", []):

        if not measure_is_eligible(column):

            continue

        roles = get_roles(column)

        score = 0

        for index, role in enumerate(priorities):

            if role in roles:

                score += (
                    len(priorities) - index
                ) * 20

        score -= float(
            column.get("missing_percentage", 0)
        )

        ranked.append((score, column))

    ranked.sort(
        key=lambda item: item[0],
        reverse=True,
    )

    return [
        column for _, column in ranked
    ]


def find_unique_measure(context, role):

    matches = [

        column

        for column in context.get("schema", [])

        if role in get_roles(column)

    ]

    if len(matches) != 1:

        return None

    column = matches[0]

    if not measure_is_eligible(column):

        return None

    return column


def is_additive(context, column):

    roles = get_roles(column)

    allowed = set(
        get_profile(context)["additive"]
    )

    return (
        len(roles) == 1
        and bool(roles.intersection(allowed))
    )


# =========================================================
# ENHANCED KEY PERFORMANCE INDICATORS
# =========================================================

def enhance_kpis(df, context, existing_kpis):

    kpis = [
        dict(metric)
        for metric in existing_kpis
    ]

    existing_ids = {
        metric["id"]
        for metric in kpis
    }

    domain = get_domain(context)

    if domain == "Sales":

        transaction = find_unique_measure(
            context,
            "transaction_total",
        )

        if transaction:

            name = transaction["column_name"]

            values = verified_numeric_values(
                df, name
            )

            if values is not None:

                average = safe_number(
                    values.mean()
                )

                if (
                    average is not None
                    and "average_transaction_amount"
                    not in existing_ids
                ):

                    kpis.append({
                        "id": "average_transaction_amount",
                        "label": "Average transaction amount per record",
                        "value": average,
                        "source_column": name,
                        "calculation": "mean",
                    })

    return kpis[:6]


# =========================================================
# CHART CONSTRUCTION
# =========================================================

def make_chart(
    chart_id,
    chart_type,
    title,
    x_label,
    y_label,
    source_columns,
    data,
    **metadata,
):

    return {
        "id": chart_id,
        "type": chart_type,
        "title": title,
        "x_label": x_label,
        "y_label": y_label,
        "source_columns": source_columns,
        "data": data,
        **metadata,
    }


def category_distribution(
    df,
    dimension,
    limit=10,
):

    values = (
        df[dimension]
        .dropna()
        .astype(str)
    )

    if values.empty:

        return None

    counts = values.value_counts()

    selected = counts.head(limit)

    return make_chart(
        f"category_{dimension}",
        "bar",
        f"Records by {readable_name(dimension)}",
        readable_name(dimension),
        "Record count",
        [dimension],
        [
            {
                "label": str(label),
                "value": int(value),
            }
            for label, value in selected.items()
        ],
        aggregation="count",
        total_groups=int(len(counts)),
        omitted_groups=max(
            0, len(counts) - limit
        ),
        missing_records=int(
            df[dimension].isna().sum()
        ),
    )


# =========================================================
# ADAPTIVE NUMERICAL DISTRIBUTIONS
# =========================================================

def adaptive_distribution(
    df,
    column,
    bins=10,
):

    values = verified_numeric_values(
        df, column
    )

    if values is None:

        return None

    values = values.dropna()

    if len(values) < 2:

        return None

    unique_count = values.nunique()

    if unique_count < 2:

        return None

    # Discrete values such as quantity:
    # use actual values instead of artificial intervals.

    if unique_count <= 15:

        counts = (
            values.value_counts()
            .sort_index()
        )

        return make_chart(
            f"discrete_{column}",
            "histogram",
            f"{readable_name(column)} distribution",
            readable_name(column),
            "Record count",
            [column],
            [
                {
                    "label": format(
                        float(value), ".12g"
                    ),
                    "value": int(count),
                }
                for value, count in counts.items()
            ],
            distribution_type="discrete",
            aggregation="count",
        )

    # Continuous numerical values:
    # calculate frequency intervals.

    counts = (
        pd.cut(
            values,
            bins=bins,
            duplicates="drop",
        )
        .value_counts()
        .sort_index()
    )

    return make_chart(
        f"distribution_{column}",
        "histogram",
        f"{readable_name(column)} distribution",
        readable_name(column),
        "Record count",
        [column],
        [
            {
                "label": str(interval),
                "value": int(count),
            }
            for interval, count in counts.items()
        ],
        distribution_type="continuous",
        aggregation="count",
    )


# =========================================================
# DOMAIN-AWARE GROUPED ANALYSIS
# =========================================================

def grouped_analysis(
    df,
    dimension,
    measure,
    operation="mean",
    limit=10,
):

    values = verified_numeric_values(
        df, measure
    )

    if values is None:

        return None

    work = pd.DataFrame({
        "category": df[dimension],
        "value": values,
    }).dropna()

    if work.empty:

        return None

    work["category"] = (
        work["category"].astype(str)
    )

    grouped = work.groupby(
        "category"
    )["value"]

    if operation == "sum":

        results = grouped.sum(
            min_count=1
        )

        prefix = "Total"

    elif operation == "mean":

        results = grouped.mean()

        prefix = "Average"

    else:

        return None

    results = results.sort_values(
        ascending=False
    )

    selected = results.head(limit)

    data = []

    for label, value in selected.items():

        number = safe_number(value)

        if number is not None:

            data.append({
                "label": str(label),
                "value": number,
            })

    if not data:

        return None

    return make_chart(
        f"{operation}_{dimension}_{measure}",
        "bar",
        (
            f"{prefix} {readable_name(measure)} "
            f"by {readable_name(dimension)}"
        ),
        readable_name(dimension),
        f"{prefix} {readable_name(measure)}",
        [dimension, measure],
        data,
        aggregation=operation,
        total_groups=int(len(results)),
        omitted_groups=max(
            0, len(results) - limit
        ),
        excluded_records=int(
            len(df) - len(work)
        ),
    )


# =========================================================
# CONTRIBUTION ANALYSIS
# =========================================================

def contribution_analysis(
    df,
    dimension,
    measure,
    limit=8,
):

    values = verified_numeric_values(
        df, measure
    )

    if values is None:

        return None

    # Percentage shares are only appropriate here
    # for non-negative values and a positive total.

    if (values.dropna() < 0).any():

        return None

    total = float(
        values.sum(min_count=1)
    )

    if not math.isfinite(total) or total <= 0:

        return None

    work = pd.DataFrame({
        "category": df[dimension],
        "value": values,
    }).dropna()

    if work.empty:

        return None

    work["category"] = (
        work["category"].astype(str)
    )

    grouped = (
        work.groupby("category")["value"]
        .sum(min_count=1)
        .sort_values(ascending=False)
    )

    if len(grouped) < 2:

        return None

    if not all(
        math.isfinite(float(value))
        for value in grouped
    ):

        return None

    selected = grouped.head(limit)

    data = []

    for label, value in selected.items():

        percentage = (
            float(value) / total
        ) * 100

        data.append({
            "label": str(label),
            "value": round(percentage, 4),
        })

    remaining = max(
        0.0,
        total - float(selected.sum()),
    )

    if remaining > total * 1e-10:

        other_label = (
            "Other or unclassified records"
        )

        existing_labels = {
            item["label"]
            for item in data
        }

        while other_label in existing_labels:

            other_label += " (combined)"

        data.append({
            "label": other_label,
            "value": round(
                remaining / total * 100,
                4,
            ),
        })

    return make_chart(
        f"contribution_{dimension}_{measure}",
        "bar",
        (
            f"{readable_name(measure)} contribution "
            f"by {readable_name(dimension)}"
        ),
        readable_name(dimension),
        "Contribution (%)",
        [dimension, measure],
        data,
        aggregation="percentage",
        denominator=safe_number(total),
        includes_other=(
            remaining > total * 1e-10
        ),
        recommended_visualization="donut",
    )


# =========================================================
# VERIFIED MONTHLY ANALYSIS
# =========================================================

def monthly_analysis(
    df,
    date_column,
    measure=None,
):

    # Do not guess ambiguous date formats.

    if not pd.api.types.is_datetime64_any_dtype(
        df[date_column]
    ):

        return None

    dates = df[date_column]

    if measure:

        values = verified_numeric_values(
            df, measure
        )

        if values is None:

            return None

        work = pd.DataFrame({
            "month": dates.dt.strftime("%Y-%m"),
            "value": values,
        }).dropna()

        results = (
            work.groupby("month")["value"]
            .sum(min_count=1)
            .sort_index()
            .tail(60)
        )

        title = (
            f"Monthly {readable_name(measure)}"
        )

        y_label = (
            f"Total {readable_name(measure)}"
        )

        sources = [
            date_column,
            measure,
        ]

    else:

        results = (
            dates.dropna()
            .dt.strftime("%Y-%m")
            .value_counts()
            .sort_index()
            .tail(60)
        )

        title = "Monthly record trend"

        y_label = "Record count"

        sources = [date_column]

    if len(results) < 2:

        return None

    return make_chart(
        f"monthly_{date_column}_{measure or 'records'}",
        "line",
        title,
        "Month",
        y_label,
        sources,
        [
            {
                "label": str(label),
                "value": safe_number(value),
            }
            for label, value in results.items()
        ],
        aggregation=(
            "sum" if measure else "count"
        ),
        missing_months_filled=False,
    )


# =========================================================
# VERIFIED ANALYTICAL INSIGHTS
# =========================================================

def generate_insights(df, context, charts):

    insights = []

    for chart in charts:

        if chart.get("aggregation") != "sum":

            continue

        if chart.get("type") != "bar":

            continue

        sources = chart.get(
            "source_columns", []
        )

        if len(sources) != 2:

            continue

        dimension, measure = sources

        values = verified_numeric_values(
            df, measure
        )

        if values is None:

            continue

        data = chart.get("data", [])

        if not data:

            continue

        leader = data[0]

        amount = leader.get("value")

        if amount is None:

            continue

        label = leader["label"]

        message = (
            f"{label} has the highest reported "
            f"{readable_name(measure)} among "
            f"the observed {readable_name(dimension)} "
            f"groups, with a total of "
            f"{amount:,.4f}".rstrip("0").rstrip(".")
            + "."
        )

        total = float(
            values.sum(min_count=1)
        )

        if (
            math.isfinite(total)
            and total > 0
            and not (values.dropna() < 0).any()
        ):

            share = amount / total * 100

            message += (
                f" This represents approximately "
                f"{share:.2f}% of the dataset's "
                f"reported total."
            )

        insights.append({
            "id": f"insight_{chart['id']}",
            "type": "leading_group",
            "title": (
                f"Leading {readable_name(dimension)}"
            ),
            "message": message,
            "source_columns": sources,
        })

        if len(insights) >= 3:

            break

    return insights


# =========================================================
# INTELLIGENT AI QUESTION SUGGESTIONS
# =========================================================

def generate_smart_questions(context):

    dimensions = rank_dimensions(context)

    measures = rank_measures(context)

    questions = [
        "What are the key characteristics of this dataset?",
        "What data quality issues should I investigate?",
    ]

    if dimensions and measures:

        dimension = dimensions[0]["column_name"]

        measure = measures[0]["column_name"]

        operation = (
            "total"
            if is_additive(context, measures[0])
            else "average"
        )

        questions.append(
            f"Show {operation} {measure} "
            f"by {dimension}, sorted from highest to lowest."
        )

        questions.append(
            f"Which {dimension} has the highest "
            f"{operation} {measure}?"
        )

        if is_additive(context, measures[0]):

            questions.append(
                f"Show total {measure} and percentage "
                f"contribution by {dimension}."
            )

        if len(dimensions) > 1:

            second_dimension = (
                dimensions[1]["column_name"]
            )

            questions.append(
                f"Compare {operation} {measure} "
                f"by {second_dimension}."
            )

    elif dimensions:

        questions.append(
            "Show the record distribution by "
            f"{dimensions[0]['column_name']}."
        )

    elif measures:

        questions.append(
            f"What is the average "
            f"{measures[0]['column_name']}?"
        )

    return list(
        dict.fromkeys(questions)
    )[:6]


# =========================================================
# INTELLIGENT CHART SELECTION
# =========================================================

def generate_intelligent_charts(df, context):

    dimensions = rank_dimensions(context)

    measures = rank_measures(context)

    charts = []

    def add_chart(chart):

        if chart is None:

            return

        if len(charts) >= 8:

            return

        if any(
            item["id"] == chart["id"]
            for item in charts
        ):

            return

        charts.append(chart)

    primary_measure = (
        measures[0] if measures else None
    )

    primary_dimension = (
        dimensions[0] if dimensions else None
    )

    # 1. Prioritize meaningful grouped metrics.

    if primary_measure and primary_dimension:

        measure_name = (
            primary_measure["column_name"]
        )

        dimension_name = (
            primary_dimension["column_name"]
        )

        additive = is_additive(
            context,
            primary_measure,
        )

        operation = (
            "sum" if additive else "mean"
        )

        add_chart(
            grouped_analysis(
                df,
                dimension_name,
                measure_name,
                operation,
            )
        )

        # 2. Contribution shares for additive metrics.

        if additive:

            add_chart(
                contribution_analysis(
                    df,
                    dimension_name,
                    measure_name,
                )
            )

        # 3. Secondary business dimension.

        if len(dimensions) > 1:

            add_chart(
                grouped_analysis(
                    df,
                    dimensions[1]["column_name"],
                    measure_name,
                    operation,
                )
            )

    # 4. Monthly trends using confirmed dates.

    for date_column in context.get(
        "date_columns", []
    )[:2]:

        measure_name = None

        if (
            primary_measure
            and is_additive(
                context,
                primary_measure,
            )
        ):

            measure_name = (
                primary_measure["column_name"]
            )

        add_chart(
            monthly_analysis(
                df,
                date_column,
                measure_name,
            )
        )

    # 5. Important categorical distributions.

    for dimension in dimensions[:2]:

        add_chart(
            category_distribution(
                df,
                dimension["column_name"],
            )
        )

    # 6. Adaptive numerical distributions.

    for measure in measures[:3]:

        add_chart(
            adaptive_distribution(
                df,
                measure["column_name"],
            )
        )

    return charts[:8]


# =========================================================
# MAIN DASHBOARD ENHANCEMENT ENTRY POINT
# =========================================================

def enhance_dashboard(df, context, dashboard):

    enhanced = dict(dashboard)

    enhanced["kpis"] = enhance_kpis(
        df,
        context,
        dashboard.get("kpis", []),
    )

    intelligent_charts = (
        generate_intelligent_charts(
            df,
            context,
        )
    )

    enhanced["charts"] = (
        intelligent_charts
        if intelligent_charts
        else dashboard.get("charts", [])
    )

    enhanced["suggested_questions"] = (
        generate_smart_questions(context)
    )

    enhanced["insights"] = generate_insights(
        df,
        context,
        enhanced["charts"],
    )

    enhanced["intelligence"] = {
        "version": "2.0",
        "strategy": "semantic_domain_ranking",
        "domain": get_domain(context),
        "ranked_dimensions": [
            column["column_name"]
            for column in rank_dimensions(context)
        ],
        "ranked_measures": [
            column["column_name"]
            for column in rank_measures(context)
        ],
        "original_data_modified": False,
    }

    return enhanced
