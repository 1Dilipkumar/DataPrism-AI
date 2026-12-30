
"""Universal dataset profiling and semantic discovery for DataPrism AI."""

from __future__ import annotations

import re
import math
import pandas as pd


# ---------------------------------------------------------
# DOMAIN KNOWLEDGE
# ---------------------------------------------------------

DOMAIN_ROLES = {
    "Sales": {
        "order_id": [
            "order id", "order number", "invoice number",
            "invoice id", "ordernumber"
        ],
        "product": [
            "product name", "product id", "product",
            "item name", "sku", "product line"
        ],
        "revenue": [
            "revenue", "sales amount", "total sales",
            "net sales", "sales revenue"
        ],
        "transaction_total": [
            "total amount", "amount paid", "transaction total"
        ],
        "quantity": [
            "quantity", "qty", "units sold", "quantity ordered"
        ],
        "unit_price": [
            "unit price", "price each", "selling price"
        ],
        "customer": [
            "customer id", "customer name", "customer"
        ],
        "order_date": [
            "order date", "invoice date", "purchase date"
        ],
    },

    "Human Resources": {
        "employee_id": [
            "employee id", "emp id", "staff id",
            "employee number", "staff number"
        ],
        "employee_name": [
            "employee name", "staff name", "emp name"
        ],
        "salary": [
            "salary", "monthly salary", "annual salary",
            "monthly income", "annual income", "base salary"
        ],
        "department": [
            "department", "department name", "division"
        ],
        "job_role": [
            "job role", "designation", "job title", "position"
        ],
        "attrition": [
            "attrition", "employee attrition",
            "termination status"
        ],
        "hire_date": [
            "hire date", "joining date", "date of joining"
        ],
        "tenure": [
            "tenure", "years at company", "years of service"
        ],
    },

    "Finance": {
        "account_id": [
            "account id", "account number", "ledger id"
        ],
        "profit": [
            "profit", "net profit", "gross profit",
            "operating profit"
        ],
        "expense": [
            "expense", "expenses", "total expenses",
            "operating expenses"
        ],
        "asset": [
            "asset", "assets", "total assets"
        ],
        "liability": [
            "liability", "liabilities", "total liabilities"
        ],
        "balance": [
            "balance", "closing balance", "account balance"
        ],
        "debit": ["debit", "debit amount"],
        "credit": ["credit", "credit amount"],
        "cash_flow": ["cash flow", "net cash flow"],
        "budget": ["budget", "budget amount"],
    },

    "Education": {
        "student_id": [
            "student id", "roll number", "admission number"
        ],
        "student_name": ["student name"],
        "subject": ["subject", "subject name", "course"],
        "score": [
            "marks", "score", "exam score", "total marks"
        ],
        "grade": ["grade", "academic grade"],
        "attendance": [
            "attendance", "attendance percentage"
        ],
        "exam_result": [
            "exam result", "pass fail", "result status"
        ],
    },

    "Healthcare": {
        "patient_id": ["patient id", "patient number"],
        "patient_name": ["patient name"],
        "diagnosis": ["diagnosis", "medical diagnosis"],
        "admission_date": ["admission date"],
        "discharge_date": ["discharge date"],
        "treatment": ["treatment", "procedure"],
        "hospital": ["hospital", "hospital name"],
        "medical_cost": ["medical cost", "treatment cost"],
    },

    "Marketing": {
        "campaign": ["campaign", "campaign id", "campaign name"],
        "impressions": ["impressions"],
        "clicks": ["clicks", "total clicks"],
        "conversions": ["conversions", "conversion count"],
        "ad_spend": ["ad spend", "advertising cost"],
        "leads": ["leads", "lead count"],
    },

    "Supply Chain": {
        "supplier": ["supplier", "supplier id", "vendor"],
        "warehouse": ["warehouse", "warehouse id"],
        "inventory": ["inventory", "stock level", "stock quantity"],
        "shipment": ["shipment id", "shipment number"],
        "delivery_date": ["delivery date"],
        "lead_time": ["lead time", "delivery lead time"],
        "shipping_cost": ["shipping cost", "freight cost"],
    },
}


SHARED_ROLES = {
    "date": ["date", "transaction date", "created date"],
    "country": ["country", "country name"],
    "region": ["region", "territory"],
    "city": ["city", "city name"],
    "state": ["state", "province"],
    "category": ["category", "category name"],
    "status": ["status", "record status"],
    "currency": ["currency", "currency code"],
    "discount": ["discount", "discount percentage"],
    "tax": ["tax", "tax amount"],
    "cost": ["cost", "total cost"],
    "age": ["age"],
    "gender": ["gender"],
    "email": ["email", "email address"],
    "phone": ["phone", "phone number", "mobile number"],
    "identifier": ["id", "record id"],
    "amount": ["amount", "value"],
}


# ---------------------------------------------------------
# COLUMN NAME NORMALIZATION
# ---------------------------------------------------------

def normalize_name(name: str) -> str:
    """
    Normalize names for matching only.
    Original dataset column names remain unchanged.
    """

    return re.sub(
        r"[^a-z0-9]",
        "",
        str(name).casefold()
    )


def readable_name(name: str) -> str:

    text = re.sub(
        r"([a-z0-9])([A-Z])",
        r"\1 \2",
        str(name)
    )

    text = re.sub(r"[_\-]+", " ", text)

    return " ".join(text.split())


# ---------------------------------------------------------
# SEMANTIC ROLE DETECTION
# ---------------------------------------------------------

def detect_roles(column_name: str) -> list[dict]:

    normalized = normalize_name(column_name)
    matches = []

    for domain, roles in DOMAIN_ROLES.items():

        for role, aliases in roles.items():

            if normalized in {
                normalize_name(alias) for alias in aliases
            }:

                matches.append({
                    "role": role,
                    "domain": domain,
                    "evidence": "exact_normalized_alias",
                    "confidence": "candidate"
                })

    for role, aliases in SHARED_ROLES.items():

        if normalized in {
            normalize_name(alias) for alias in aliases
        }:

            matches.append({
                "role": role,
                "domain": "Shared",
                "evidence": "exact_normalized_alias",
                "confidence": "candidate"
            })

    return matches


# ---------------------------------------------------------
# STRUCTURAL TYPE DETECTION
# ---------------------------------------------------------

def infer_structural_type(series: pd.Series) -> str:

    if pd.api.types.is_bool_dtype(series):
        return "boolean"

    if pd.api.types.is_datetime64_any_dtype(series):
        return "datetime"

    if pd.api.types.is_numeric_dtype(series):
        return "numeric"

    non_null = series.dropna()

    if non_null.empty:
        return "empty"

    sample = non_null.head(1000).astype(str).str.strip()

    numeric_ratio = float(
        pd.to_numeric(
            sample,
            errors="coerce"
        ).notna().mean()
    )

    if numeric_ratio >= 0.95:
        return "numeric_candidate"

    # Only inspect date-shaped strings.
    date_pattern = (
        r"^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}"
        r"|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})"
        r"(?:[ T].*)?$"
    )

    date_ratio = float(
        sample.str.match(date_pattern).mean()
    )

    if date_ratio >= 0.90:
        return "date_candidate"

    unique_count = int(non_null.nunique())
    unique_ratio = unique_count / len(non_null)

    if unique_count <= 30 and unique_ratio <= 0.50:
        return "categorical"

    return "text"


# ---------------------------------------------------------
# ANALYTICAL ROLE CLASSIFICATION
# ---------------------------------------------------------

def classify_column(
    structural_type: str,
    semantic_roles: list[dict],
    unique_ratio: float,
) -> str:

    roles = {
        item["role"] for item in semantic_roles
    }

    if any(
        role.endswith("_id") or role == "identifier"
        for role in roles
    ):
        return "identifier"

    if roles.intersection({
        "phone", "email", "patient_name",
        "employee_name", "student_name"
    }):
        return "attribute"

    if roles.intersection({
        "customer", "product", "supplier",
        "campaign", "warehouse", "hospital",
        "category", "status", "job_role",
        "department", "country", "region",
        "city", "state", "gender", "currency"
    }):
        return "dimension"

    if structural_type in {
        "datetime", "date_candidate"
    }:
        return "temporal"

    if structural_type == "boolean":
        return "dimension"

    if structural_type in {
        "numeric", "numeric_candidate"
    }:
        return "measure_candidate"

    if structural_type == "empty":
        return "empty"

    if unique_ratio >= 0.98:
        return "unique_attribute"

    return "dimension"


# ---------------------------------------------------------
# SAFE NUMERIC STATISTICS
# ---------------------------------------------------------

def finite_number(value):

    try:
        number = float(value)

        if math.isfinite(number):
            return number

    except (TypeError, ValueError, OverflowError):
        pass

    return None


def numeric_statistics(series: pd.Series) -> dict:

    numeric = pd.to_numeric(
        series,
        errors="coerce"
    ).dropna()

    numeric = numeric[
        numeric.map(lambda value: finite_number(value) is not None)
    ]

    if numeric.empty:
        return {}

    return {
        "minimum": finite_number(numeric.min()),
        "maximum": finite_number(numeric.max()),
        "mean": finite_number(numeric.mean()),
        "median": finite_number(numeric.median()),
        "standard_deviation": finite_number(numeric.std()),
    }


# ---------------------------------------------------------
# COMPLETE COLUMN PROFILING
# ---------------------------------------------------------

def profile_column(
    series: pd.Series,
    column_name: str,
    position: int,
) -> dict:

    total = len(series)
    missing = int(series.isna().sum())
    non_null_count = total - missing
    unique_count = int(series.nunique(dropna=True))

    unique_ratio = (
        unique_count / non_null_count
        if non_null_count
        else 0.0
    )

    structural_type = infer_structural_type(series)
    semantic_roles = detect_roles(column_name)

    analytical_role = classify_column(
        structural_type,
        semantic_roles,
        unique_ratio
    )

    result = {
        "position": position,
        "column_name": str(column_name),
        "display_name": readable_name(column_name),
        "normalized_name": normalize_name(column_name),
        "original_dtype": str(series.dtype),
        "structural_type": structural_type,
        "analytical_role": analytical_role,
        "semantic_roles": semantic_roles,
        "missing_count": missing,
        "missing_percentage": round(
            missing / total * 100, 2
        ) if total else 0.0,
        "unique_count": unique_count,
        "unique_ratio": round(unique_ratio, 4),
        "requires_review": (
            len(semantic_roles) > 1
            or structural_type in {
                "numeric_candidate", "date_candidate"
            }
            or any(
                role["role"] in {
                    "amount", "transaction_total"
                }
                for role in semantic_roles
            )
        ),
    }

    if analytical_role == "measure_candidate":
        result["statistics"] = numeric_statistics(series)

    return result


# ---------------------------------------------------------
# DOMAIN CLASSIFICATION
# ---------------------------------------------------------

def detect_domain(columns: list[dict]) -> dict:

    evidence = {
        domain: set()
        for domain in DOMAIN_ROLES
    }

    for column in columns:

        for match in column["semantic_roles"]:

            domain = match["domain"]

            if domain in evidence:
                evidence[domain].add(match["role"])

    scores = {
        domain: len(roles)
        for domain, roles in evidence.items()
    }

    ranked = sorted(
        scores.items(),
        key=lambda item: item[1],
        reverse=True
    )

    top_domain, top_score = ranked[0]
    second_score = ranked[1][1]

    if top_score < 2:

        domain = "General Analytics"
        confidence = "low"

    elif top_score == second_score:

        domain = "Mixed or Ambiguous"
        confidence = "low"

    else:

        domain = top_domain

        confidence = (
            "high"
            if top_score >= 4
            and top_score - second_score >= 2
            else "medium"
        )

    return {
        "domain": domain,
        "confidence": confidence,
        "domain_scores": scores,
        "matched_roles": {
            name: sorted(roles)
            for name, roles in evidence.items()
            if roles
        },
        "requires_confirmation": confidence != "high",
    }


# ---------------------------------------------------------
# UNIVERSAL DATASET INTELLIGENCE
# ---------------------------------------------------------

def understand_dataset(
    df: pd.DataFrame,
    dataset_name: str = "Untitled Dataset",
) -> dict:

    if not isinstance(df, pd.DataFrame):
        raise TypeError("Expected a pandas DataFrame.")

    if len(df.columns) == 0:
        raise ValueError("Dataset contains no columns.")

    columns = [
        profile_column(
            df.iloc[:, position],
            str(column_name),
            position
        )
        for position, column_name in enumerate(df.columns)
    ]

    domain_info = detect_domain(columns)

    total_rows = int(len(df))
    total_columns = int(len(df.columns))
    total_cells = total_rows * total_columns

    missing_cells = sum(
        column["missing_count"]
        for column in columns
    )

    normalized_names = [
        column["normalized_name"]
        for column in columns
    ]

    warnings = []

    if len(set(normalized_names)) != len(normalized_names):
        warnings.append(
            "Column-name collision detected. "
            "Original columns have been preserved."
        )

    if df.columns.duplicated().any():
        warnings.append(
            "Duplicate original column names detected. "
            "Unique SQL aliases are required before querying."
        )

    if total_rows == 0:
        warnings.append("Dataset contains no records.")

    return {
        "dataset_name": dataset_name,
        "domain": domain_info,
        "overview": {
            "rows": total_rows,
            "columns": total_columns,
            "total_cells": total_cells,
            "missing_cells": missing_cells,
            "duplicate_rows": int(df.duplicated().sum()),
            "completeness_percentage": round(
                (1 - missing_cells / total_cells) * 100,
                2
            ) if total_cells else None,
        },
        "schema": columns,
        "identifiers": [
            c["column_name"]
            for c in columns
            if c["analytical_role"] == "identifier"
        ],
        "measures": [
            c["column_name"]
            for c in columns
            if c["analytical_role"] == "measure_candidate"
        ],
        "dimensions": [
            c["column_name"]
            for c in columns
            if c["analytical_role"] == "dimension"
        ],
        "date_columns": [
            c["column_name"]
            for c in columns
            if c["analytical_role"] == "temporal"
        ],
        "review_columns": [
            c["column_name"]
            for c in columns
            if c["requires_review"]
        ],
        "warnings": warnings,
    }
