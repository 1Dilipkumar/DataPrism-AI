
"""
DataPrism AI - Predictive Intelligence Engine

Domain-independent statistical analysis,
forecasting and supervised machine learning.

All operations preserve the original dataset.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

from scipy.stats import median_abs_deviation

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from statsmodels.tsa.holtwinters import (
    ExponentialSmoothing,
)


# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

MAX_MODEL_ROWS = 30000
MAX_MODEL_FEATURES = 20
MAX_CORRELATION_COLUMNS = 30
MAX_FORECAST_PERIODS = 90
MAX_ANOMALY_RESULTS = 200

RANDOM_STATE = 42


class PredictiveError(ValueError):
    """Invalid or unsupported analytical request."""


# --------------------------------------------------
# GENERAL UTILITIES
# --------------------------------------------------

def safe_number(value, decimals=4):
    try:
        number = float(value)

        if not math.isfinite(number):
            return None

        return round(number, decimals)

    except (TypeError, ValueError, OverflowError):
        return None


def require_column(df, column):
    if column not in df.columns:
        raise PredictiveError(
            f"Column '{column}' does not exist."
        )


def numeric_series(df, column):
    require_column(df, column)

    if pd.api.types.is_bool_dtype(df[column]):
        raise PredictiveError(
            f"'{column}' is a boolean column."
        )

    values = pd.to_numeric(
        df[column],
        errors="coerce",
    ).replace(
        [np.inf, -np.inf],
        np.nan,
    )

    invalid = (
        df[column].notna() & values.isna()
    ).sum()

    if invalid:
        raise PredictiveError(
            f"'{column}' contains {invalid} invalid "
            "numeric values. Review data quality first."
        )

    return values.astype(float)


def normalized_name(column):
    return "".join(
        character
        for character in str(column).lower()
        if character.isalnum()
    )


def is_identifier(column):
    name = normalized_name(column)

    return (
        name == "id"
        or name.endswith("identifier")
        or name in {
            "employeeid",
            "customerid",
            "orderid",
            "productid",
            "studentid",
            "patientid",
            "sellerid",
            "accountid",
            "transactionid",
            "recordid",
        }
    )


def is_sensitive(column):
    name = normalized_name(column)

    return (
        name in {
            "name",
            "age",
            "gender",
            "sex",
            "race",
            "religion",
            "ethnicity",
            "address",
            "diagnosis",
            "dateofbirth",
            "dob",
            "nationality",
        }
        or any(
            token in name
            for token in (
                "email",
                "phone",
                "password",
                "aadhaar",
                "passport",
                "customername",
                "employeename",
                "patientname",
                "studentname",
                "creditcard",
                "bankaccount",
            )
        )
    )


def parse_dates(series):
    """
    Accept confirmed datetime columns and
    unambiguous ISO-style date strings.

    Ambiguous dates require explicit cleaning.
    """

    if pd.api.types.is_datetime64_any_dtype(
        series
    ):
        return pd.to_datetime(
            series,
            errors="coerce",
            utc=True,
        ).dt.tz_convert(None)

    text = series.astype("string").str.strip()

    iso_mask = text.str.match(
        r"^\d{4}-\d{2}-\d{2}(?:[T ].*)?$",
        na=False,
    )

    return pd.to_datetime(
        text.where(iso_mask),
        format="ISO8601",
        errors="coerce",
        utc=True,
    ).dt.tz_convert(None)


# --------------------------------------------------
# DATASET CAPABILITIES
# --------------------------------------------------

def get_predictive_capabilities(df):
    numeric_columns = []
    date_columns = []
    categorical_columns = []
    excluded_columns = []

    for column in df.columns:
        series = df[column]

        if (
            is_identifier(column)
            or is_sensitive(column)
        ):
            excluded_columns.append(column)
            continue

        if (
            pd.api.types.is_numeric_dtype(series)
            and not pd.api.types.is_bool_dtype(series)
        ):
            values = series.replace(
                [np.inf, -np.inf],
                np.nan,
            ).dropna()

            if (
                len(values) >= 10
                and values.nunique() > 1
            ):
                numeric_columns.append(column)

            continue

        non_null = series.dropna()

        if non_null.empty:
            continue

        sample = non_null.head(500)

        dates = parse_dates(sample)

        if (
            dates.notna().mean() >= 0.95
            and dates.nunique() >= 3
        ):
            date_columns.append(column)
            continue

        unique_count = series.nunique(
            dropna=True
        )

        if 2 <= unique_count <= 30:
            categorical_columns.append(column)

    return {
        "rows": int(len(df)),
        "numeric_columns": numeric_columns,
        "date_columns": date_columns,
        "categorical_columns": categorical_columns,
        "excluded_columns": excluded_columns,
        "available_analyses": {
            "forecasting": bool(
                date_columns
                and numeric_columns
            ),
            "anomaly_detection": bool(
                numeric_columns
            ),
            "correlation": (
                len(numeric_columns) >= 2
            ),
            "predictive_modelling": (
                len(df) >= 100
                and len(
                    numeric_columns
                    + categorical_columns
                ) >= 2
            ),
        },
        "limits": {
            "maximum_forecast_periods":
                MAX_FORECAST_PERIODS,
            "maximum_model_rows":
                MAX_MODEL_ROWS,
            "maximum_model_features":
                MAX_MODEL_FEATURES,
        },
        "original_data_modified": False,
    }


# --------------------------------------------------
# 1. TIME-SERIES FORECASTING
# --------------------------------------------------

def forecast_series(
    df,
    date_column,
    value_column,
    periods=12,
    frequency="monthly",
    aggregation="sum",
):
    require_column(df, date_column)

    if not 1 <= periods <= MAX_FORECAST_PERIODS:
        raise PredictiveError(
            "Forecast periods must be between 1 and 90."
        )

    frequencies = {
        "daily": "D",
        "weekly": "W",
        "monthly": "MS",
    }

    if frequency not in frequencies:
        raise PredictiveError(
            "Choose daily, weekly or monthly."
        )

    if aggregation not in {"sum", "mean"}:
        raise PredictiveError(
            "Aggregation must be sum or mean."
        )

    dates = parse_dates(df[date_column])
    values = numeric_series(df, value_column)

    valid = dates.notna() & values.notna()

    excluded_rows = int((~valid).sum())

    if valid.sum() < 12:
        raise PredictiveError(
            "Insufficient valid historical observations."
        )

    if valid.mean() < 0.8:
        raise PredictiveError(
            "Too many invalid or missing observations."
        )

    data = pd.DataFrame({
        "date": dates[valid],
        "value": values[valid],
    }).sort_values("date")

    rule = frequencies[frequency]

    indexed = data.set_index("date")["value"]

    if aggregation == "sum":
        series = indexed.resample(rule).sum(
            min_count=1
        )
    else:
        series = indexed.resample(rule).mean()

    if series.isna().any():
        raise PredictiveError(
            "Historical periods are missing. "
            "Choose a different frequency or review "
            "the missing periods before forecasting."
        )

    if len(series) < 12:
        raise PredictiveError(
            "At least 12 complete historical periods "
            "are required at the selected frequency."
        )

    if len(series) > 5000:
        raise PredictiveError(
            "Too many historical periods. "
            "Choose a coarser frequency."
        )

    # Hold out the latest observations.
    test_size = max(
        3,
        min(30, int(len(series) * 0.2)),
    )

    train = series.iloc[:-test_size]
    test = series.iloc[-test_size:]

    candidates = {}

    # Naive baseline.
    naive_predictions = np.repeat(
        float(train.iloc[-1]),
        len(test),
    )

    candidates["Naive baseline"] = {
        "predictions": naive_predictions,
        "mae": float(
            mean_absolute_error(
                test,
                naive_predictions,
            )
        ),
    }

    # Damped Holt trend model.
    try:
        model = ExponentialSmoothing(
            train,
            trend="add",
            damped_trend=True,
            seasonal=None,
            initialization_method="estimated",
        ).fit(optimized=True)

        predictions = np.asarray(
            model.forecast(len(test)),
            dtype=float,
        )

        if np.isfinite(predictions).all():
            candidates["Damped Holt trend"] = {
                "predictions": predictions,
                "mae": float(
                    mean_absolute_error(
                        test,
                        predictions,
                    )
                ),
            }

    except Exception:
        pass

    # Seasonal model only when enough cycles exist.
    seasonal_period = {
        "daily": 7,
        "weekly": 52,
        "monthly": 12,
    }[frequency]

    if len(train) >= seasonal_period * 3:
        try:
            model = ExponentialSmoothing(
                train,
                trend="add",
                damped_trend=True,
                seasonal="add",
                seasonal_periods=seasonal_period,
                initialization_method="estimated",
            ).fit(optimized=True)

            predictions = np.asarray(
                model.forecast(len(test)),
                dtype=float,
            )

            if np.isfinite(predictions).all():
                candidates["Seasonal Holt-Winters"] = {
                    "predictions": predictions,
                    "mae": float(
                        mean_absolute_error(
                            test,
                            predictions,
                        )
                    ),
                }

        except Exception:
            pass

    selected_model = min(
        candidates,
        key=lambda name: candidates[name]["mae"],
    )

    validation_predictions = candidates[
        selected_model
    ]["predictions"]

    residuals = (
        test.to_numpy(dtype=float)
        - validation_predictions
    )

    validation_mae = candidates[
        selected_model
    ]["mae"]

    validation_rmse = float(
        np.sqrt(
            mean_squared_error(
                test,
                validation_predictions,
            )
        )
    )

    warnings = [
        "Forecasts are estimates, not guaranteed outcomes.",
        "The model assumes historical patterns remain relevant.",
        "Model selection and error estimates use the same "
        "holdout period and may be optimistic.",
    ]

    # Refit the selected model using all history.
    try:
        if selected_model == "Naive baseline":
            future_values = np.repeat(
                float(series.iloc[-1]),
                periods,
            )

        else:
            seasonal = (
                "add"
                if selected_model
                == "Seasonal Holt-Winters"
                else None
            )

            model = ExponentialSmoothing(
                series,
                trend="add",
                damped_trend=True,
                seasonal=seasonal,
                seasonal_periods=(
                    seasonal_period
                    if seasonal
                    else None
                ),
                initialization_method="estimated",
            ).fit(optimized=True)

            future_values = np.asarray(
                model.forecast(periods),
                dtype=float,
            )

    except Exception as error:
        raise PredictiveError(
            "The selected forecasting model "
            "could not be fitted to the full history."
        ) from error

    if not np.isfinite(future_values).all():
        raise PredictiveError(
            "Forecast produced non-finite values."
        )

    future_dates = pd.date_range(
        start=series.index[-1],
        periods=periods + 1,
        freq=rule,
    )[1:]

    # Approximate error bands, not calibrated
    # statistical prediction intervals.
    error_scale = float(
        np.sqrt(np.mean(residuals ** 2))
    )

    forecast = []

    for index, (date, value) in enumerate(
        zip(future_dates, future_values)
    ):
        margin = (
            1.96
            * error_scale
            * np.sqrt(index + 1)
        )

        forecast.append({
            "date": date.isoformat(),
            "prediction": safe_number(value),
            "lower_estimate": safe_number(
                value - margin
            ),
            "upper_estimate": safe_number(
                value + margin
            ),
        })

    if (
        (series >= 0).all()
        and (future_values < 0).any()
    ):
        warnings.append(
            "Some forecasts are negative despite "
            "non-negative historical observations. "
            "Review their business validity."
        )

    return {
        "status": "success",
        "analysis": "forecasting",
        "model": selected_model,
        "date_column": date_column,
        "value_column": value_column,
        "frequency": frequency,
        "aggregation": aggregation,
        "historical_periods": int(len(series)),
        "forecast_periods": int(periods),
        "excluded_rows": excluded_rows,
        "validation": {
            "method": "chronological_holdout",
            "training_periods": int(len(train)),
            "testing_periods": int(len(test)),
            "mae": safe_number(validation_mae),
            "rmse": safe_number(validation_rmse),
            "baseline_mae": safe_number(
                candidates["Naive baseline"]["mae"]
            ),
            "candidate_models": [
                {
                    "model": name,
                    "mae": safe_number(result["mae"]),
                }
                for name, result
                in candidates.items()
            ],
        },
        "history": [
            {
                "date": date.isoformat(),
                "value": safe_number(value),
            }
            for date, value
            in series.tail(365).items()
        ],
        "forecast": forecast,
        "uncertainty_type":
            "approximate_holdout_error_band",
        "warnings": warnings,
        "original_data_modified": False,
    }


# --------------------------------------------------
# 2. ANOMALY DETECTION
# --------------------------------------------------

def detect_anomalies(
    df,
    column,
    method="iqr",
    sensitivity=1.5,
):
    values = numeric_series(df, column)

    valid_positions = np.flatnonzero(
        values.notna().to_numpy()
    )

    clean = values.dropna().to_numpy(
        dtype=float
    )

    if len(clean) < 10:
        raise PredictiveError(
            "At least 10 valid values are required."
        )

    if method == "iqr":
        if not 0.5 <= sensitivity <= 5:
            raise PredictiveError(
                "IQR sensitivity must be 0.5 to 5."
            )

        q1, q3 = np.percentile(
            clean,
            [25, 75],
        )

        spread = q3 - q1

        if spread == 0:
            raise PredictiveError(
                "Interquartile range is zero. "
                "Try another variable or method."
            )

        lower = q1 - sensitivity * spread
        upper = q3 + sensitivity * spread

        mask = (
            (clean < lower)
            | (clean > upper)
        )

        scores = np.maximum(
            np.maximum(
                lower - clean,
                clean - upper,
            ),
            0,
        ) / spread

    elif method == "modified_zscore":
        if not 2 <= sensitivity <= 6:
            raise PredictiveError(
                "Modified Z-score threshold "
                "must be between 2 and 6."
            )

        median = np.median(clean)

        mad = median_abs_deviation(
            clean,
            scale=1,
        )

        if mad == 0:
            raise PredictiveError(
                "Median absolute deviation is zero."
            )

        scores = np.abs(
            0.67448975 * (clean - median) / mad
        )

        mask = scores > sensitivity

        distance = (
            sensitivity * mad / 0.67448975
        )

        lower = median - distance
        upper = median + distance

    else:
        raise PredictiveError(
            "Unsupported anomaly detection method."
        )

    flagged = np.flatnonzero(mask)

    ranked = flagged[
        np.argsort(
            scores[flagged]
        )[::-1]
    ]

    anomalies = []

    for position in ranked[:MAX_ANOMALY_RESULTS]:
        anomalies.append({
            "row_number": int(
                valid_positions[position] + 1
            ),
            "value": safe_number(clean[position]),
            "anomaly_score": safe_number(
                scores[position]
            ),
            "direction": (
                "low"
                if clean[position] < lower
                else "high"
            ),
        })

    # Compact distribution for visualization.
    counts, edges = np.histogram(
        clean,
        bins=30,
    )

    distribution = [
        {
            "lower": safe_number(edges[index]),
            "upper": safe_number(edges[index + 1]),
            "count": int(count),
        }
        for index, count in enumerate(counts)
    ]

    return {
        "status": "success",
        "analysis": "anomaly_detection",
        "column": column,
        "method": method,
        "sensitivity": sensitivity,
        "valid_records": int(len(clean)),
        "missing_records": int(values.isna().sum()),
        "anomaly_count": int(len(flagged)),
        "anomaly_percentage": safe_number(
            100 * len(flagged) / len(clean)
        ),
        "lower_bound": safe_number(lower),
        "upper_bound": safe_number(upper),
        "statistics": {
            "mean": safe_number(np.mean(clean)),
            "median": safe_number(np.median(clean)),
            "minimum": safe_number(np.min(clean)),
            "maximum": safe_number(np.max(clean)),
            "standard_deviation": safe_number(
                np.std(clean, ddof=1)
            ),
        },
        "anomalies": anomalies,
        "distribution": distribution,
        "truncated": (
            len(flagged) > MAX_ANOMALY_RESULTS
        ),
        "warnings": [
            "Statistical anomalies are not necessarily "
            "errors, fraud or invalid observations.",
            "Row numbers refer to the current cleaned "
            "dataset, not original spreadsheet rows.",
        ],
        "original_data_modified": False,
    }


# --------------------------------------------------
# 3. CORRELATION ANALYSIS
# --------------------------------------------------

def analyze_correlations(
    df,
    columns=None,
    method="pearson",
):
    if method not in {
        "pearson",
        "spearman",
    }:
        raise PredictiveError(
            "Choose Pearson or Spearman correlation."
        )

    capabilities = get_predictive_capabilities(df)

    eligible = capabilities["numeric_columns"]

    if columns is None:
        columns = eligible[
            :MAX_CORRELATION_COLUMNS
        ]

    columns = list(dict.fromkeys(columns))

    if not 2 <= len(columns) <= MAX_CORRELATION_COLUMNS:
        raise PredictiveError(
            "Select between 2 and 30 numeric columns."
        )

    if any(
        column not in eligible
        for column in columns
    ):
        raise PredictiveError(
            "One or more selected columns are "
            "not eligible numeric measures."
        )

    data = pd.DataFrame({
        column: numeric_series(df, column)
        for column in columns
    })

    matrix = data.corr(
        method=method,
        min_periods=10,
    )

    present = data.notna().astype("int64")

    sample_counts = present.T.dot(present)

    relationships = []

    for i, first in enumerate(columns):
        for second in columns[i + 1:]:
            coefficient = safe_number(
                matrix.loc[first, second]
            )

            if coefficient is None:
                continue

            strength = abs(coefficient)

            relationships.append({
                "variable_1": first,
                "variable_2": second,
                "correlation": coefficient,
                "sample_size": int(
                    sample_counts.loc[first, second]
                ),
                "direction": (
                    "positive"
                    if coefficient > 0
                    else "negative"
                    if coefficient < 0
                    else "none"
                ),
                "strength": (
                    "strong"
                    if strength >= 0.7
                    else "moderate"
                    if strength >= 0.4
                    else "weak"
                ),
            })

    relationships.sort(
        key=lambda item: abs(
            item["correlation"]
        ),
        reverse=True,
    )

    return {
        "status": "success",
        "analysis": "correlation",
        "method": method,
        "columns": columns,
        "matrix": [
            [
                safe_number(value)
                for value in row
            ]
            for row in matrix.to_numpy()
        ],
        "sample_counts": (
            sample_counts.to_numpy().tolist()
        ),
        "relationships": relationships[:20],
        "warnings": [
            "Correlation does not establish causation.",
            "Missing values are excluded pairwise.",
            "Derived columns may show strong "
            "mathematical relationships.",
            "Correlation strength labels are "
            "descriptive, not significance tests.",
        ],
        "original_data_modified": False,
    }


# --------------------------------------------------
# 4. SUPERVISED PREDICTIVE MODELLING
# --------------------------------------------------

def train_predictive_model(
    df,
    target,
    features,
    task="auto",
    split_strategy="random",
    date_column=None,
):
    require_column(df, target)

    if len(df) < 100:
        raise PredictiveError(
            "At least 100 records are required."
        )

    if (
        is_identifier(target)
        or is_sensitive(target)
    ):
        raise PredictiveError(
            "Identifier and recognized sensitive "
            "columns cannot be prediction targets."
        )

    features = list(
        dict.fromkeys(features)
    )

    if not 1 <= len(features) <= MAX_MODEL_FEATURES:
        raise PredictiveError(
            "Select between 1 and 20 features."
        )

    if target in features:
        raise PredictiveError(
            "The target cannot also be an input feature."
        )

    capabilities = get_predictive_capabilities(df)

    eligible = set(
        capabilities["numeric_columns"]
        + capabilities["categorical_columns"]
    )

    for feature in features:
        require_column(df, feature)

        if feature not in eligible:
            raise PredictiveError(
                f"'{feature}' is not an eligible feature."
            )

    if task not in {
        "auto",
        "classification",
        "regression",
    }:
        raise PredictiveError(
            "Unsupported modelling task."
        )

    if split_strategy not in {
        "random",
        "chronological",
    }:
        raise PredictiveError(
            "Choose random or chronological validation."
        )

    data = df.loc[
        df[target].notna(),
        features + [target],
    ].copy()

    if len(data) < 100:
        raise PredictiveError(
            "Insufficient records with valid targets."
        )

    if task == "auto":
        task = (
            "regression"
            if (
                pd.api.types.is_numeric_dtype(
                    data[target]
                )
                and data[target].nunique() > 20
            )
            else "classification"
        )

    if task == "regression":
        data[target] = numeric_series(
            data,
            target,
        )

        if data[target].nunique() < 2:
            raise PredictiveError(
                "Regression target must vary."
            )

    else:
        data[target] = (
            data[target].astype(str)
        )

        if not 2 <= data[target].nunique() <= 30:
            raise PredictiveError(
                "Classification requires 2 to 30 classes."
            )

        if data[target].value_counts().min() < 10:
            raise PredictiveError(
                "Each target class requires at "
                "least 10 observations."
            )

    original_eligible_rows = len(data)

    # Detect direct copies of the target.
    for feature in features:
        same = (
            data[feature].astype("string")
            == data[target].astype("string")
        ).fillna(False)

        if same.mean() >= 0.99:
            raise PredictiveError(
                f"'{feature}' appears to duplicate "
                "the target. Remove it to avoid leakage."
            )

    if split_strategy == "chronological":
        if not date_column:
            raise PredictiveError(
                "Select a chronological split date column."
            )

        require_column(df, date_column)

        if date_column in features:
            raise PredictiveError(
                "The split date cannot be an input feature."
            )

        split_dates = parse_dates(
            df.loc[data.index, date_column]
        )

        if split_dates.isna().any():
            raise PredictiveError(
                "Chronological validation requires "
                "valid dates for all selected records."
            )

        data = data.assign(
            __split_date=split_dates
        ).sort_values("__split_date")

        # Use the most recent records when capped.
        data = data.tail(MAX_MODEL_ROWS)

        boundary = int(len(data) * 0.8)

        cutoff = data.iloc[
            boundary
        ]["__split_date"]

        training = data[
            data["__split_date"] < cutoff
        ]

        testing = data[
            data["__split_date"] >= cutoff
        ]

        if (
            len(training) < 50
            or len(testing) < 20
        ):
            raise PredictiveError(
                "Insufficient separate chronological "
                "training and testing observations."
            )

        X_train = training[features].copy()
        X_test = testing[features].copy()

        y_train = training[target]
        y_test = testing[target]

    else:
        if len(data) > MAX_MODEL_ROWS:
            data = data.sample(
                MAX_MODEL_ROWS,
                random_state=RANDOM_STATE,
            )

        X = data[features].copy()
        y = data[target]

        try:
            (
                X_train,
                X_test,
                y_train,
                y_test,
            ) = train_test_split(
                X,
                y,
                test_size=0.2,
                random_state=RANDOM_STATE,
                stratify=(
                    y
                    if task == "classification"
                    else None
                ),
            )

        except ValueError as error:
            raise PredictiveError(
                "Unable to create a valid train/test split."
            ) from error

    if task == "classification":
        if (
            y_train.nunique() < 2
            or y_test.nunique() < 2
            or not set(y_test).issubset(
                set(y_train)
            )
        ):
            raise PredictiveError(
                "Training and testing partitions "
                "have incompatible target classes."
            )

    numeric_features = [
        column
        for column in features
        if column in capabilities["numeric_columns"]
    ]

    categorical_features = [
        column
        for column in features
        if column not in numeric_features
    ]

    # Normalize data types before preprocessing.
    for frame in (X_train, X_test):
        for column in numeric_features:
            frame[column] = pd.to_numeric(
                frame[column],
                errors="coerce",
            ).astype(float).replace(
                [np.inf, -np.inf],
                np.nan,
            )

        for column in categorical_features:
            frame[column] = (
                frame[column]
                .astype("string")
                .astype(object)
            )

            frame[column] = frame[column].where(
                frame[column].notna(),
                np.nan,
            )

    for column in features:
        if X_train[column].isna().all():
            raise PredictiveError(
                f"'{column}' has no valid training values."
            )

    transformers = []

    if numeric_features:
        transformers.append((
            "numeric",
            SimpleImputer(strategy="median"),
            numeric_features,
        ))

    if categorical_features:
        transformers.append((
            "categorical",
            Pipeline([
                (
                    "imputer",
                    SimpleImputer(
                        strategy="most_frequent"
                    ),
                ),
                (
                    "encoder",
                    OneHotEncoder(
                        handle_unknown="ignore",
                        max_categories=30,
                    ),
                ),
            ]),
            categorical_features,
        ))

    preprocessing = ColumnTransformer(
        transformers=transformers,
        remainder="drop",
    )

    if task == "regression":
        estimator = RandomForestRegressor(
            n_estimators=80,
            max_depth=12,
            min_samples_leaf=5,
            random_state=RANDOM_STATE,
            n_jobs=2,
        )

    else:
        estimator = RandomForestClassifier(
            n_estimators=80,
            max_depth=12,
            min_samples_leaf=5,
            class_weight="balanced_subsample",
            random_state=RANDOM_STATE,
            n_jobs=2,
        )

    pipeline = Pipeline([
        ("preprocessing", preprocessing),
        ("model", estimator),
    ])

    # Preprocessing is fitted on training data only.
    pipeline.fit(X_train, y_train)

    predictions = pipeline.predict(X_test)

    if task == "regression":
        baseline = np.repeat(
            float(y_train.median()),
            len(y_test),
        )

        metrics = {
            "mae": safe_number(
                mean_absolute_error(
                    y_test,
                    predictions,
                )
            ),
            "rmse": safe_number(
                np.sqrt(
                    mean_squared_error(
                        y_test,
                        predictions,
                    )
                )
            ),
            "r2": safe_number(
                r2_score(
                    y_test,
                    predictions,
                )
            ),
            "baseline_mae": safe_number(
                mean_absolute_error(
                    y_test,
                    baseline,
                )
            ),
        }

    else:
        baseline = np.repeat(
            y_train.mode().iloc[0],
            len(y_test),
        )

        metrics = {
            "accuracy": safe_number(
                accuracy_score(
                    y_test,
                    predictions,
                )
            ),
            "balanced_accuracy": safe_number(
                balanced_accuracy_score(
                    y_test,
                    predictions,
                )
            ),
            "weighted_f1": safe_number(
                f1_score(
                    y_test,
                    predictions,
                    average="weighted",
                    zero_division=0,
                )
            ),
            "baseline_accuracy": safe_number(
                accuracy_score(
                    y_test,
                    baseline,
                )
            ),
        }

    # Aggregate encoded feature importance
    # back to original input columns.
    fitted_preprocessor = pipeline.named_steps[
        "preprocessing"
    ]

    importances = pipeline.named_steps[
        "model"
    ].feature_importances_

    feature_scores = {}
    offset = 0

    for column in numeric_features:
        feature_scores[column] = float(
            importances[offset]
        )

        offset += 1

    if categorical_features:
        encoder = (
            fitted_preprocessor
            .named_transformers_["categorical"]
            .named_steps["encoder"]
        )

        for index, column in enumerate(
            categorical_features
        ):
            width = len(
                encoder.categories_[index]
            )

            infrequent = (
                encoder.infrequent_categories_[index]
            )

            if infrequent is not None:
                width -= len(infrequent) - 1

            feature_scores[column] = float(
                importances[
                    offset:offset + width
                ].sum()
            )

            offset += width

    importance_results = sorted(
        [
            {
                "feature": column,
                "importance_percentage": safe_number(
                    score * 100
                ),
            }
            for column, score
            in feature_scores.items()
        ],
        key=lambda item:
            item["importance_percentage"] or 0,
        reverse=True,
    )

    examples = []

    for actual, predicted in zip(
        y_test.iloc[:100],
        predictions[:100],
    ):
        examples.append({
            "actual": (
                safe_number(actual)
                if task == "regression"
                else str(actual)
            ),
            "predicted": (
                safe_number(predicted)
                if task == "regression"
                else str(predicted)
            ),
        })

    return {
        "status": "success",
        "analysis": "predictive_modelling",
        "task": task,
        "model": type(estimator).__name__,
        "target": target,
        "features": features,
        "training_records": int(len(X_train)),
        "testing_records": int(len(X_test)),
        "eligible_records": int(
            original_eligible_rows
        ),
        "sampled": (
            original_eligible_rows > MAX_MODEL_ROWS
        ),
        "validation": {
            "method": split_strategy,
            "metrics": metrics,
        },
        "feature_importance": importance_results,
        "prediction_examples": examples,
        "model_persisted": False,
        "warnings": [
            "Performance is measured on one held-out "
            "test partition, not external validation.",
            "Feature importance does not establish "
            "causal influence.",
            "Check for derived features, repeated entities "
            "and other forms of target leakage.",
            "Automatic sensitive-column detection "
            "is incomplete and is not a fairness audit.",
            "Do not use this exploratory model for "
            "high-stakes individual decisions.",
            "The trained model is not saved for deployment.",
        ],
        "original_data_modified": False,
    }
