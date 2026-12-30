
"""Universal, conservative data cleaning for DataPrism AI."""

from __future__ import annotations

import re
import math
import numpy as np
import pandas as pd

from backend.dataset_engine import understand_dataset


MISSING_TOKENS = {
    "", "n/a", "null", "nan", "none", "missing"
}

NUMERIC_PATTERN = re.compile(
    r"^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$"
)

GROUPED_NUMBER_PATTERN = re.compile(
    r"^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$"
)

ISO_DATE_PATTERN = re.compile(
    r"^\d{4}-\d{2}-\d{2}$"
)


# ---------------------------------------------------------
# SAFE VALUE COMPARISON
# ---------------------------------------------------------

def values_equal(old, new):

    if pd.isna(old) and pd.isna(new):
        return True

    if pd.isna(old) or pd.isna(new):
        return False

    return bool(old == new)


# ---------------------------------------------------------
# AUDIT LOG
# ---------------------------------------------------------

def add_audit(
    audit,
    column,
    operation,
    affected_rows,
    description,
):

    if affected_rows > 0:

        audit.append({
            "column": column,
            "operation": operation,
            "affected_rows": int(affected_rows),
            "description": description,
        })


# ---------------------------------------------------------
# UNIQUE COLUMN NAMES
# ---------------------------------------------------------

def make_unique_headers(columns):

    used = set()
    output = []
    mapping = []

    for position, original in enumerate(columns):

        base = str(original).strip()

        if not base:
            base = f"column_{position + 1}"

        candidate = base
        counter = 2

        while candidate.casefold() in used:

            candidate = f"{base}_{counter}"
            counter += 1

        used.add(candidate.casefold())
        output.append(candidate)

        mapping.append({
            "position": position,
            "original": str(original),
            "cleaned": candidate,
        })

    return output, mapping


# ---------------------------------------------------------
# TEXT CLEANING
# ---------------------------------------------------------

def clean_text_series(series):

    def clean_value(value):

        if isinstance(value, str):

            value = value.strip()

            if value == "":
                return pd.NA

        return value

    return series.map(clean_value)


# ---------------------------------------------------------
# NUMERIC CANDIDATE DETECTION
# ---------------------------------------------------------

def parse_numeric_value(value):

    if pd.isna(value):
        return np.nan

    if isinstance(value, (bool, np.bool_)):
        return np.nan

    text = str(value).strip()

    if GROUPED_NUMBER_PATTERN.fullmatch(text):
        text = text.replace(",", "")

    if not NUMERIC_PATTERN.fullmatch(text):
        return np.nan

    try:

        number = float(text)

        return number if math.isfinite(number) else np.nan

    except (ValueError, TypeError, OverflowError):

        return np.nan


def inspect_numeric_values(series):

    non_null = series.dropna()

    if non_null.empty:
        return None

    parsed = non_null.map(parse_numeric_value)

    valid_ratio = float(parsed.notna().mean())

    if valid_ratio < 0.80:
        return None

    return {
        "type": "numeric_conversion",
        "parseable_values": int(parsed.notna().sum()),
        "unparseable_values": int(parsed.isna().sum()),
        "confidence": round(valid_ratio, 4),
        "requires_approval": True,
        "message": (
            "Values appear numeric. Review units, "
            "identifiers and formatting before conversion."
        ),
    }


# ---------------------------------------------------------
# DATE QUALITY INSPECTION
# ---------------------------------------------------------

def inspect_dates(series):

    values = series.dropna().astype(str)

    if values.empty:
        return None

    date_shaped = values.str.match(
        r"^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}"
        r"|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})$"
    )

    if float(date_shaped.mean()) < 0.50:
        return None

    ambiguous = 0
    invalid_iso = 0

    for value in values[date_shaped]:

        if ISO_DATE_PATTERN.fullmatch(value):

            parsed = pd.to_datetime(
                value,
                format="%Y-%m-%d",
                errors="coerce"
            )

            if pd.isna(parsed):
                invalid_iso += 1

            continue

        parts = re.split(r"[-/]", value)

        if len(parts) == 3 and len(parts[0]) <= 2:

            first = int(parts[0])
            second = int(parts[1])

            if (
                1 <= first <= 12
                and 1 <= second <= 12
                and first != second
            ):
                ambiguous += 1

    return {
        "type": "date_format_review",
        "ambiguous_dates": ambiguous,
        "invalid_iso_dates": invalid_iso,
        "requires_approval": True,
        "message": (
            "Confirm the date convention before "
            "converting non-ISO date values."
        ),
    }


# ---------------------------------------------------------
# CATEGORY CONSISTENCY
# ---------------------------------------------------------

def inspect_categories(series):

    values = series.dropna()

    if values.empty:
        return []

    if values.nunique() > 100:
        return []

    groups = {}

    for value in values.unique():

        if not isinstance(value, str):
            continue

        key = re.sub(
            r"\s+",
            " ",
            value.strip()
        ).casefold()

        groups.setdefault(key, []).append(value)

    return [
        {
            "type": "category_consistency",
            "variants": variants,
            "requires_approval": True,
            "message": (
                "Possible equivalent category labels."
            ),
        }
        for variants in groups.values()
        if len(variants) > 1
    ]


# ---------------------------------------------------------
# OUTLIER DETECTION
# ---------------------------------------------------------

def inspect_outliers(series):

    if not pd.api.types.is_numeric_dtype(series):
        return None

    if pd.api.types.is_bool_dtype(series):
        return None

    values = pd.to_numeric(
        series,
        errors="coerce"
    ).replace(
        [np.inf, -np.inf],
        np.nan
    ).dropna()

    if len(values) < 8:
        return None

    q1 = float(values.quantile(0.25))
    q3 = float(values.quantile(0.75))
    iqr = q3 - q1

    if iqr <= 0:
        return None

    lower = q1 - 1.5 * iqr
    upper = q3 + 1.5 * iqr

    count = int(
        ((values < lower) | (values > upper)).sum()
    )

    if count == 0:
        return None

    return {
        "type": "potential_outliers",
        "count": count,
        "lower_bound": lower,
        "upper_bound": upper,
        "requires_approval": True,
        "message": (
            "Unusual values detected using IQR. "
            "No values have been removed."
        ),
    }


# ---------------------------------------------------------
# UNIVERSAL CLEANING ENGINE
# ---------------------------------------------------------

def clean_dataset(
    raw: pd.DataFrame,
    dataset_name: str = "Untitled Dataset",
    remove_duplicates: bool = False,
    normalize_missing_tokens: bool = False,
):

    if not isinstance(raw, pd.DataFrame):
        raise TypeError("Expected a pandas DataFrame.")

    if len(raw.columns) == 0:
        raise ValueError("Dataset contains no columns.")

    df = raw.copy(deep=True)

    audit = []
    recommendations = []

    before = understand_dataset(
        raw,
        dataset_name
    )

    # Preserve all columns with unique SQL-friendly names.

    headers, mapping = make_unique_headers(df.columns)

    df.columns = headers

    for item in mapping:

        if item["original"] != item["cleaned"]:

            audit.append({
                "column": item["cleaned"],
                "operation": "header_standardization",
                "affected_rows": 0,
                "description": (
                    f"{item['original']} renamed to "
                    f"{item['cleaned']}"
                ),
            })

    # Safe whitespace cleaning.

    for column in df.columns:

        series = df[column]

        if (
            pd.api.types.is_object_dtype(series)
            or pd.api.types.is_string_dtype(series)
        ):

            cleaned = clean_text_series(series)

            changed = sum(
                not values_equal(old, new)
                for old, new in zip(series, cleaned)
            )

            df[column] = cleaned

            add_audit(
                audit,
                column,
                "whitespace_cleaning",
                changed,
                "Trimmed outer whitespace and normalized empty strings."
            )

            # Optional missing-value token normalization.

            token_mask = df[column].map(
                lambda value: (
                    isinstance(value, str)
                    and value.casefold() in MISSING_TOKENS
                )
            )

            token_count = int(token_mask.sum())

            if token_count:

                if normalize_missing_tokens:

                    df.loc[token_mask, column] = pd.NA

                    add_audit(
                        audit,
                        column,
                        "missing_token_normalization",
                        token_count,
                        "Converted approved missing tokens to null."
                    )

                else:

                    recommendations.append({
                        "column": column,
                        "type": "possible_missing_tokens",
                        "count": token_count,
                        "requires_approval": True,
                    })

    # Detect empty rows without deleting them.

    empty_rows = int(df.isna().all(axis=1).sum())

    if empty_rows:

        recommendations.append({
            "type": "empty_rows",
            "count": empty_rows,
            "requires_approval": True,
        })

    # Detect duplicates. Removal is opt-in.

    duplicates_detected = int(df.duplicated().sum())
    duplicates_removed = 0

    if remove_duplicates:

        df = df.drop_duplicates().copy()

        duplicates_removed = duplicates_detected

        add_audit(
            audit,
            None,
            "duplicate_removal",
            duplicates_removed,
            "Removed exact duplicate rows with approval."
        )

    elif duplicates_detected:

        recommendations.append({
            "type": "exact_duplicates",
            "count": duplicates_detected,
            "requires_approval": True,
        })

    # Inspect the cleaned schema.

    context = understand_dataset(
        df,
        dataset_name
    )

    # Detect remaining quality issues.

    for info in context["schema"]:

        column = info["column_name"]
        series = df[column]

        role = info["analytical_role"]

        if info["missing_count"] > 0:

            recommendations.append({
                "column": column,
                "type": "missing_values",
                "count": info["missing_count"],
                "requires_approval": True,
            })

        if info["structural_type"] == "empty":

            recommendations.append({
                "column": column,
                "type": "empty_column",
                "requires_approval": True,
            })

            continue

        if role == "identifier":
            continue

        if not pd.api.types.is_numeric_dtype(series):

            if role not in {
                "identifier", "attribute"
            }:

                numeric_issue = inspect_numeric_values(
                    series
                )

                if numeric_issue:

                    recommendations.append({
                        "column": column,
                        **numeric_issue,
                    })

            date_issue = inspect_dates(series)

            if date_issue:

                recommendations.append({
                    "column": column,
                    **date_issue,
                })

            if role == "dimension":

                for issue in inspect_categories(series):

                    recommendations.append({
                        "column": column,
                        **issue,
                    })

        if role == "measure_candidate":

            outlier_issue = inspect_outliers(series)

            if outlier_issue:

                recommendations.append({
                    "column": column,
                    **outlier_issue,
                })

    df = df.reset_index(drop=True)

    report = {
        "dataset_name": dataset_name,
        "original_rows": int(len(raw)),
        "cleaned_rows": int(len(df)),
        "original_columns": int(len(raw.columns)),
        "cleaned_columns": int(len(df.columns)),
        "duplicates_detected": duplicates_detected,
        "duplicates_removed": duplicates_removed,
        "before": before["overview"],
        "after": context["overview"],
        "column_mapping": mapping,
        "audit_log": audit,
        "recommendations": recommendations,
        "recommendations_count": len(recommendations),
        "original_data_preserved": True,
    }

    return df, report
