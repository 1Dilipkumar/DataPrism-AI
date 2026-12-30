
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from uuid import UUID


app = FastAPI(
    title="DataPrism AI",
    description="Universal AI-powered Data Intelligence Platform",
    version="1.0.0-dev",
    docs_url="/docs",
    redoc_url="/redoc",
)


# Allow communication with the local React frontend.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


# Local deployment security controls.

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=[
        "localhost",
        "127.0.0.1",
        "[::1]",
        "testserver",
    ],
)

TRUSTED_BROWSER_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
}


@app.middleware("http")
async def local_security_middleware(request, call_next):

    origin = request.headers.get("origin")

    if (
        request.method in {
            "POST", "PUT", "PATCH", "DELETE"
        }
        and origin is not None
        and origin not in TRUSTED_BROWSER_ORIGINS
    ):
        response = JSONResponse(
            status_code=403,
            content={
                "detail": "Untrusted browser origin."
            },
        )

    else:
        response = await call_next(request)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"

    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"

    return response


@app.get("/")
def root():
    return {
        "application": "DataPrism AI",
        "tagline": "Transform any dataset into actionable intelligence",
        "version": "1.0.0-dev",
        "status": "online",
        "documentation": "/docs",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": "DataPrism AI Backend",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/capabilities")
def capabilities():
    return {
        "platform": "DataPrism AI",
        "planned_domains": [
            "Sales",
            "Human Resources",
            "Finance",
            "Healthcare",
            "Education",
            "Marketing",
            "Supply Chain",
            "General Analytics",
        ],
        "planned_file_formats": [
            "csv",
            "xlsx",
            "xls",
        ],
        "features": {
            "backend_api": True,
            "dataset_understanding": False,
            "intelligent_cleaning": False,
            "dynamic_dashboards": False,
            "conversational_ai": False,
            "sql_intelligence": False,
            "predictive_analytics": False,
            "report_generation": False,
        },
    }


# ---------------------------------------------------------
# DATASET INTELLIGENCE API
# ---------------------------------------------------------

import logging

from fastapi import (
    UploadFile,
    File,
    Form,
    HTTPException,
    Query,
)

from starlette.concurrency import run_in_threadpool

from backend.dataset_manager import (
    MAX_FILE_SIZE,
    process_dataset,
    list_datasets,
    get_dataset,
    delete_dataset,
    dataframe_preview,
)


logger = logging.getLogger("eclipse")


@app.post("/api/datasets/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    remove_duplicates: bool = Form(False),
    normalize_missing_tokens: bool = Form(False),
):

    try:

        content = await file.read(MAX_FILE_SIZE + 1)

        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=413,
                detail="Maximum file size is 25 MB."
            )

        return await run_in_threadpool(
            process_dataset,
            file.filename or "dataset.csv",
            content,
            remove_duplicates,
            normalize_missing_tokens,
        )

    except HTTPException:
        raise

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error

    except Exception as error:

        logger.error(
            "Dataset processing failed: %s",
            type(error).__name__
        )

        raise HTTPException(
            status_code=500,
            detail="Dataset processing failed."
        ) from error

    finally:
        await file.close()


@app.get("/api/datasets")
def datasets_list():

    return {
        "datasets": list_datasets()
    }


def require_dataset(dataset_id):

    try:
        parsed_id = UUID(str(dataset_id))

        if str(parsed_id) != str(dataset_id):
            raise ValueError("Noncanonical identifier")

    except (ValueError, TypeError, AttributeError) as error:

        raise HTTPException(
            status_code=400,
            detail="Invalid dataset identifier."
        ) from error

    try:
        return get_dataset(dataset_id)

    except KeyError as error:

        raise HTTPException(
            status_code=404,
            detail="Dataset not found."
        ) from error


@app.get("/api/datasets/{dataset_id}")
def dataset_details(dataset_id: str):

    dataset = require_dataset(dataset_id)

    return dataset["metadata"]


@app.get("/api/datasets/{dataset_id}/schema")
def dataset_schema(dataset_id: str):

    dataset = require_dataset(dataset_id)

    return dataset["context"]


@app.get("/api/datasets/{dataset_id}/quality")
def dataset_quality(dataset_id: str):

    dataset = require_dataset(dataset_id)

    return dataset["cleaning_report"]


@app.get("/api/datasets/{dataset_id}/dashboard")
def dataset_dashboard(dataset_id: str):

    dataset = require_dataset(dataset_id)

    return dataset["dashboard"]


@app.get("/api/datasets/{dataset_id}/preview")
def dataset_preview(
    dataset_id: str,
    version: str = Query(
        "cleaned",
        pattern="^(raw|cleaned)$"
    ),
    limit: int = Query(50, ge=1, le=500),
):

    dataset = require_dataset(dataset_id)

    return dataframe_preview(
        dataset[version],
        limit
    )


@app.delete("/api/datasets/{dataset_id}")
def remove_dataset(dataset_id: str):

    try:
        return delete_dataset(dataset_id)

    except KeyError as error:

        raise HTTPException(
            status_code=404,
            detail="Dataset not found."
        ) from error


# ---------------------------------------------------------
# DATAPRISM AI CONVERSATIONAL API
# ---------------------------------------------------------

from typing import Literal

from pydantic import BaseModel, Field

from backend.conversation_engine import ask_eclipse
from backend.ai_provider import provider_status


class ChatMessage(BaseModel):

    role: Literal["user", "assistant"]
    content: str = Field(
        min_length=1,
        max_length=1500
    )


class ChatRequest(BaseModel):

    question: str = Field(
        min_length=1,
        max_length=3000
    )

    dataset_id: str | None = None

    history: list[ChatMessage] = Field(
        default_factory=list,
        max_length=6
    )


@app.get("/api/ai/status")
async def ai_status():

    return await run_in_threadpool(
        provider_status
    )


@app.post("/api/chat")
async def chat_with_eclipse(request: ChatRequest):

    df = None
    context = None
    dataset_name = "Untitled Dataset"

    if request.dataset_id:

        dataset = require_dataset(
            request.dataset_id
        )

        df = dataset["cleaned"]
        context = dataset["context"]

        dataset_name = dataset["metadata"]["filename"]

    history = [
        message.model_dump()
        for message in request.history
    ]

    try:

        response = await run_in_threadpool(
            ask_eclipse,
            question=request.question,
            df=df,
            dataset_name=dataset_name,
            history=history,
            context=context,
            dataset_id=request.dataset_id,
        )

        return {
            "dataset_id": request.dataset_id,
            "question": request.question,
            **response,
        }

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error

    except Exception as error:

        logger.exception(
            "Conversational analysis failed"
        )

        raise HTTPException(
            status_code=500,
            detail="DataPrism AI could not process the request."
        ) from error

# =========================================================
# DATAPRISM AI — DYNAMIC DASHBOARD FILTERING
# =========================================================

import pandas as pd

from backend.analytics_engine import generate_dashboard
from backend.dataset_manager import PROCESSING_LOCK


class DashboardFilterRequest(BaseModel):

    selections: dict[str, list[str]] = Field(
        default_factory=dict
    )

    date_ranges: dict[str, list[str]] = Field(
        default_factory=dict
    )


def build_filtered_dashboard(dataset, request):

    df = dataset["cleaned"]
    original_dashboard = dataset["dashboard"]

    filename = dataset["metadata"]["filename"]

    available_filters = {
        item["column"]: item
        for item in original_dashboard.get("filters", [])
    }

    if len(request.selections) + len(request.date_ranges) > 10:
        raise ValueError("Too many active filters.")

    mask = pd.Series(True, index=df.index)

    applied_filters = {}

    # -----------------------------------------------------
    # CATEGORICAL FILTERS
    # -----------------------------------------------------

    for column, selected_values in request.selections.items():

        definition = available_filters.get(column)

        if (
            definition is None
            or definition.get("type") != "multiselect"
            or column not in df.columns
        ):
            raise ValueError(
                f"Unsupported categorical filter: {column}"
            )

        if not selected_values:
            continue

        if len(selected_values) > 100:
            raise ValueError(
                "Too many selected filter values."
            )

        allowed_values = {
            str(value)
            for value in definition.get("options", [])
        }

        selected_values = list(dict.fromkeys(selected_values))

        if not set(selected_values).issubset(allowed_values):
            raise ValueError(
                f"Invalid filter values for {column}."
            )

        column_values = df[column].astype("string")

        mask &= column_values.isin(selected_values)

        applied_filters[column] = selected_values

    # -----------------------------------------------------
    # DATE RANGE FILTERS
    # -----------------------------------------------------

    for column, selected_range in request.date_ranges.items():

        definition = available_filters.get(column)

        if (
            definition is None
            or definition.get("type") != "date_range"
            or column not in df.columns
        ):
            raise ValueError(
                f"Unsupported date filter: {column}"
            )

        if not selected_range:
            continue

        if len(selected_range) != 2:
            raise ValueError(
                "Date ranges require a start and end date."
            )

        try:

            start = pd.Timestamp(selected_range[0])
            end = pd.Timestamp(selected_range[1])

            if pd.isna(start) or pd.isna(end):
                raise ValueError("Invalid date.")

            if start.tzinfo is not None or end.tzinfo is not None:
                raise ValueError(
                    "Use calendar dates without timezone offsets."
                )

            if start != start.normalize() or end != end.normalize():
                raise ValueError(
                    "Use calendar dates without time components."
                )

            if start > end:
                raise ValueError(
                    "Start date must precede end date."
                )

            dates = pd.to_datetime(
                df[column],
                errors="coerce"
            )

            if dates.dt.tz is not None:
                dates = dates.dt.tz_localize(None)

            dates = dates.dt.normalize()

            mask &= (
                dates.notna()
                & dates.ge(start)
                & dates.le(end)
            )

        except (ValueError, TypeError, OverflowError) as error:

            raise ValueError(
                f"Invalid date range for {column}."
            ) from error

        applied_filters[column] = selected_range

    # -----------------------------------------------------
    # RESET / UNFILTERED DASHBOARD
    # -----------------------------------------------------

    if not applied_filters:

        return {
            **original_dashboard,
            "filter_context": {
                "active": False,
                "original_rows": int(len(df)),
                "filtered_rows": int(len(df)),
                "retained_percentage": 100.0,
                "applied_filters": {},
                "original_data_modified": False,
            },
        }

    # -----------------------------------------------------
    # FILTERED DATASET
    # -----------------------------------------------------

    filtered_df = df.loc[mask].copy()

    original_rows = int(len(df))
    filtered_rows = int(len(filtered_df))

    retained_percentage = (
        round(filtered_rows / original_rows * 100, 4)
        if original_rows
        else 0.0
    )

    filter_context = {
        "active": True,
        "original_rows": original_rows,
        "filtered_rows": filtered_rows,
        "retained_percentage": retained_percentage,
        "applied_filters": applied_filters,
        "original_data_modified": False,
    }

    # -----------------------------------------------------
    # EMPTY FILTER RESULTS
    # -----------------------------------------------------

    if filtered_df.empty:

        empty_kpis = []

        for metric in original_dashboard.get("kpis", []):

            calculation = metric.get("calculation")

            value = (
                0
                if calculation in {
                    "count_rows",
                    "count_distinct",
                    "sum",
                    "count",
                }
                else None
            )

            empty_kpis.append({
                **metric,
                "value": value,
            })

        return {
            **original_dashboard,
            "kpis": empty_kpis,
            "charts": [],
            "insights": [],
            "suggested_questions": [],
            "overview": {
                **original_dashboard["overview"],
                "rows": 0,
                "total_cells": 0,
                "missing_cells": 0,
                "duplicate_rows": 0,
                "completeness_percentage": None,
            },
            "warnings": [
                "No records match the selected filters."
            ],
            "filter_context": filter_context,
        }

    # -----------------------------------------------------
    # RECALCULATE ANALYTICS
    # -----------------------------------------------------

    filtered_dashboard = generate_dashboard(
        filtered_df,
        filename,
    )

    warnings = list(
        filtered_dashboard.get("warnings", [])
    )

    if (
        filtered_dashboard.get("domain")
        != original_dashboard.get("domain")
    ):
        warnings.append(
            "Domain detection changed within the filtered "
            "subset. Review the resulting metrics."
        )

    # Preserve original filter options so users can
    # change selections without losing available values.

    filtered_dashboard["filters"] = (
        original_dashboard.get("filters", [])
    )

    filtered_dashboard["warnings"] = warnings

    filtered_dashboard["filter_context"] = filter_context

    return filtered_dashboard


# =========================================================
# FILTERING API ENDPOINT
# =========================================================

@app.post("/api/datasets/{dataset_id}/dashboard/filter")
def filter_dataset_dashboard(
    dataset_id: str,
    request: DashboardFilterRequest,
):

    dataset = require_dataset(dataset_id)

    acquired = PROCESSING_LOCK.acquire(blocking=False)

    if not acquired:

        raise HTTPException(
            status_code=429,
            detail=(
                "Another dataset operation is running. "
                "Please try again shortly."
            ),
        )

    try:

        return build_filtered_dashboard(
            dataset,
            request,
        )

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail=str(error),
        ) from error

    except Exception as error:

        logger.exception(
            "Dashboard filtering failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to calculate filtered analytics.",
        ) from error

    finally:

        PROCESSING_LOCK.release()

# =========================================================
# DATAPRISM AI — SQL STUDIO API
# =========================================================

from backend.sql_engine import (
    execute_sql,
    SQLValidationError,
    SQLExecutionError,
    MAX_QUERY_LENGTH,
    MAX_RESULT_ROWS,
    MAX_QUERY_SECONDS,
    ALLOWED_FUNCTIONS,
)


class SQLStudioRequest(BaseModel):

    sql: str = Field(
        min_length=1,
        max_length=MAX_QUERY_LENGTH,
    )


# ---------------------------------------------------------
# SQL STUDIO CONFIGURATION
# ---------------------------------------------------------

@app.get("/api/sql/capabilities")
def sql_studio_capabilities():

    return {
        "engine": "SQLite",
        "dialect": "sqlite",
        "table_name": "dataset",
        "read_only": True,
        "maximum_query_length": MAX_QUERY_LENGTH,
        "maximum_result_rows": MAX_RESULT_ROWS,
        "query_timeout_seconds": MAX_QUERY_SECONDS,
        "supported_functions": sorted(ALLOWED_FUNCTIONS),
        "supports": {
            "select": True,
            "aggregation": True,
            "group_by": True,
            "order_by": True,
            "subqueries": True,
            "common_table_expressions": True,
            "window_functions": True,
            "data_modification": False,
            "external_databases": False,
        },
    }


# ---------------------------------------------------------
# SQL STUDIO EXECUTION
# ---------------------------------------------------------

@app.post("/api/datasets/{dataset_id}/sql")
def execute_studio_query(
    dataset_id: str,
    request: SQLStudioRequest,
):

    dataset = require_dataset(dataset_id)

    if not request.sql.strip():

        raise HTTPException(
            status_code=400,
            detail="Enter a SQL query before executing.",
        )

    acquired = PROCESSING_LOCK.acquire(blocking=False)

    if not acquired:

        raise HTTPException(
            status_code=429,
            detail=(
                "Another dataset operation is running. "
                "Please try again shortly."
            ),
        )

    try:

        result = execute_sql(
            dataset["cleaned"],
            request.sql,
        )

        return {
            **result,
            "dataset_id": dataset_id,
            "dataset_name": dataset["metadata"]["filename"],
            "engine": "SQLite",
            "read_only": True,
            "original_data_modified": False,
        }

    except SQLValidationError as error:

        raise HTTPException(
            status_code=400,
            detail={
                "type": "validation_error",
                "message": str(error),
            },
        ) from error

    except SQLExecutionError as error:

        raise HTTPException(
            status_code=400,
            detail={
                "type": "execution_error",
                "message": str(error),
            },
        ) from error

    except ValueError as error:

        raise HTTPException(
            status_code=400,
            detail={
                "type": "invalid_request",
                "message": str(error),
            },
        ) from error

    except Exception as error:

        logger.exception(
            "SQL Studio execution failed"
        )

        raise HTTPException(
            status_code=500,
            detail={
                "type": "internal_error",
                "message": "Unable to execute the SQL query.",
            },
        ) from error

    finally:

        PROCESSING_LOCK.release()

# ==================================================
# DATAPRISM AI - PREDICTIVE INTELLIGENCE API
# ==================================================

from backend.predictive_engine import (
    PredictiveError,
    get_predictive_capabilities,
    forecast_series,
    detect_anomalies,
    analyze_correlations,
    train_predictive_model,
)


# --------------------------------------------------
# REQUEST MODELS
# --------------------------------------------------

class ForecastRequest(BaseModel):
    date_column: str = Field(
        min_length=1,
        max_length=500,
    )

    value_column: str = Field(
        min_length=1,
        max_length=500,
    )

    periods: int = Field(
        default=12,
        ge=1,
        le=90,
    )

    frequency: str = "monthly"

    aggregation: str = "sum"


class AnomalyRequest(BaseModel):
    column: str = Field(
        min_length=1,
        max_length=500,
    )

    method: str = "iqr"

    sensitivity: float = Field(
        default=1.5,
        ge=0.5,
        le=6,
    )


class CorrelationRequest(BaseModel):
    columns: list[str] | None = Field(
        default=None,
        max_length=30,
    )

    method: str = "pearson"


class PredictiveModelRequest(BaseModel):
    target: str = Field(
        min_length=1,
        max_length=500,
    )

    features: list[str] = Field(
        min_length=1,
        max_length=20,
    )

    task: str = "auto"

    split_strategy: str = "random"

    date_column: str | None = Field(
        default=None,
        max_length=500,
    )


# --------------------------------------------------
# PROTECTED PREDICTIVE EXECUTION
# --------------------------------------------------

def execute_predictive_analysis(
    dataset_id,
    analysis_function,
    **parameters,
):
    dataset = require_dataset(dataset_id)

    if not PROCESSING_LOCK.acquire(
        blocking=False
    ):
        raise HTTPException(
            status_code=429,
            detail=(
                "DataPrism AI is processing another "
                "analytical request. Please try again."
            ),
        )

    try:
        result = analysis_function(
            dataset["cleaned"],
            **parameters,
        )

        return {
            **result,
            "dataset_id": dataset_id,
            "data_version": "cleaned",
            "original_data_modified": False,
        }

    except PredictiveError as error:
        raise HTTPException(
            status_code=400,
            detail={
                "type": "predictive_validation_error",
                "message": str(error),
            },
        ) from error

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail={
                "type": "invalid_analysis_request",
                "message": str(error),
            },
        ) from error

    except Exception as error:
        logger.exception(
            "Predictive analysis failed"
        )

        raise HTTPException(
            status_code=500,
            detail={
                "type": "predictive_internal_error",
                "message": (
                    "Unable to complete the analysis. "
                    "Review the dataset and try again."
                ),
            },
        ) from error

    finally:
        PROCESSING_LOCK.release()


# --------------------------------------------------
# 1. PREDICTIVE CAPABILITIES
# --------------------------------------------------

@app.get(
    "/api/datasets/{dataset_id}/predictive/capabilities"
)
def predictive_capabilities(dataset_id: str):
    return execute_predictive_analysis(
        dataset_id,
        get_predictive_capabilities,
    )


# --------------------------------------------------
# 2. TIME-SERIES FORECASTING
# --------------------------------------------------

@app.post(
    "/api/datasets/{dataset_id}/predictive/forecast"
)
def predictive_forecast(
    dataset_id: str,
    request: ForecastRequest,
):
    return execute_predictive_analysis(
        dataset_id,
        forecast_series,
        date_column=request.date_column,
        value_column=request.value_column,
        periods=request.periods,
        frequency=request.frequency,
        aggregation=request.aggregation,
    )


# --------------------------------------------------
# 3. ANOMALY DETECTION
# --------------------------------------------------

@app.post(
    "/api/datasets/{dataset_id}/predictive/anomalies"
)
def predictive_anomalies(
    dataset_id: str,
    request: AnomalyRequest,
):
    return execute_predictive_analysis(
        dataset_id,
        detect_anomalies,
        column=request.column,
        method=request.method,
        sensitivity=request.sensitivity,
    )


# --------------------------------------------------
# 4. CORRELATION ANALYSIS
# --------------------------------------------------

@app.post(
    "/api/datasets/{dataset_id}/predictive/correlation"
)
def predictive_correlation(
    dataset_id: str,
    request: CorrelationRequest,
):
    return execute_predictive_analysis(
        dataset_id,
        analyze_correlations,
        columns=request.columns,
        method=request.method,
    )


# --------------------------------------------------
# 5. PREDICTIVE MODEL TRAINING
# --------------------------------------------------

@app.post(
    "/api/datasets/{dataset_id}/predictive/train"
)
def predictive_train(
    dataset_id: str,
    request: PredictiveModelRequest,
):
    return execute_predictive_analysis(
        dataset_id,
        train_predictive_model,
        target=request.target,
        features=request.features,
        task=request.task,
        split_strategy=request.split_strategy,
        date_column=request.date_column,
    )

# ==================================================
# INTELLIGENT REPORTING API
# ==================================================

from typing import Literal

from fastapi.responses import Response

from backend.report_engine import (
    get_report_capabilities,
    build_report,
    export_report,
)


class ReportRequest(BaseModel):

    report_type: Literal[
        "executive",
        "comprehensive",
        "quality",
        "analytical",
    ] = "comprehensive"

    sections: list[str] | None = Field(
        default=None,
        max_length=7,
    )

    title: str | None = Field(
        default=None,
        max_length=150,
    )


class ReportExportRequest(ReportRequest):

    output_format: Literal[
        "pdf",
        "xlsx",
        "json",
    ] = "pdf"


# ==================================================
# REPORT CAPABILITIES
# ==================================================

@app.get("/api/reports/capabilities")
def report_capabilities():

    return get_report_capabilities()


# ==================================================
# GENERATE REPORT PREVIEW
# ==================================================

@app.post("/api/datasets/{dataset_id}/reports/preview")
def preview_dataset_report(
    dataset_id: str,
    request: ReportRequest,
):

    dataset = require_dataset(dataset_id)

    if not PROCESSING_LOCK.acquire(blocking=False):
        raise HTTPException(
            status_code=429,
            detail=(
                "The analytical engine is busy. "
                "Please try again shortly."
            ),
        )

    try:

        report = build_report(
            dataset=dataset,
            report_type=request.report_type,
            sections=request.sections,
            title=request.title,
        )

        return {
            "status": "success",
            "dataset_id": dataset_id,
            "report": report,
        }

    except ValueError as exc:

        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:

        logger.exception(
            "Report preview generation failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to generate report preview.",
        ) from exc

    finally:

        PROCESSING_LOCK.release()


# ==================================================
# DOWNLOAD REPORT
# ==================================================

@app.post("/api/datasets/{dataset_id}/reports/export")
def export_dataset_report(
    dataset_id: str,
    request: ReportExportRequest,
):

    dataset = require_dataset(dataset_id)

    if not PROCESSING_LOCK.acquire(blocking=False):
        raise HTTPException(
            status_code=429,
            detail=(
                "The analytical engine is busy. "
                "Please try again shortly."
            ),
        )

    try:

        report = build_report(
            dataset=dataset,
            report_type=request.report_type,
            sections=request.sections,
            title=request.title,
        )

        exported = export_report(
            report=report,
            output_format=request.output_format,
        )

        return Response(
            content=exported["data"],
            media_type=exported["media_type"],
            headers={
                "Content-Disposition": (
                    'attachment; filename="'
                    + exported["filename"]
                    + '"'
                ),
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )

    except ValueError as exc:

        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:

        logger.exception(
            "Report export generation failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to export the requested report.",
        ) from exc

    finally:

        PROCESSING_LOCK.release()

# ==================================================
# SYSTEM CONTROL CENTER API
# ==================================================

from backend.system_engine import (
    get_system_resources,
    get_software_environment,
    get_application_information,
)


# ==================================================
# LIVE RESOURCE MONITORING
# ==================================================

@app.get("/api/system/resources")
def system_resources():

    try:

        return get_system_resources()

    except Exception as exc:

        logger.exception(
            "System resource monitoring failed"
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to retrieve system resources."
            ),
        ) from exc


# ==================================================
# SOFTWARE ENVIRONMENT
# ==================================================

@app.get("/api/system/environment")
def system_environment():

    try:

        return get_software_environment()

    except Exception as exc:

        logger.exception(
            "Software environment inspection failed"
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "Unable to retrieve software environment."
            ),
        ) from exc


# ==================================================
# APPLICATION INFORMATION
# ==================================================

@app.get("/api/system/information")
def system_information():

    return get_application_information()


# ==================================================
# SYSTEM DIAGNOSTICS
# ==================================================

@app.get("/api/system/diagnostics")
def system_diagnostics():

    checks = []

    def run_check(name, function):

        try:

            result = function()

            checks.append({
                "name": name,
                "status": "passed",
                "details": result,
            })

        except Exception:

            logger.exception(
                "Diagnostic check failed: %s",
                name,
            )

            checks.append({
                "name": name,
                "status": "failed",
                "details": (
                    "Diagnostic check could not complete."
                ),
            })

    def check_resources():

        resources = get_system_resources()

        return {
            "cpu_percentage": resources[
                "cpu"
            ]["usage_percentage"],

            "memory_percentage": resources[
                "memory"
            ]["usage_percentage"],

            "disk_free_gb": resources[
                "disk"
            ]["free_gb"],

            "recommendations": resources[
                "recommendations"
            ],
        }

    def check_sql():

        test_data = pd.DataFrame({
            "value": [10, 20, 30],
        })

        result = execute_sql(
            test_data,
            'SELECT SUM("value") AS total FROM dataset',
        )

        if (
            result.get("status") != "success"
            or result.get("rows") != [[60]]
        ):

            raise RuntimeError(
                "SQL verification failed."
            )

        return {
            "engine": "SQLite",
            "test_result": 60,
            "read_only": True,
        }

    def check_analytics():

        test_data = pd.DataFrame({
            "OrderID": ["A1", "A2", "A3"],
            "Category": ["A", "B", "A"],
            "TotalAmount": [100, 200, 300],
        })

        dashboard = generate_dashboard(
            test_data,
            "System Diagnostic Dataset",
        )

        if dashboard.get(
            "overview", {}
        ).get("rows") != 3:

            raise RuntimeError(
                "Analytics verification failed."
            )

        return {
            "records_analyzed": 3,
            "domain": dashboard.get("domain"),
            "kpis_generated": len(
                dashboard.get("kpis", [])
            ),
            "charts_generated": len(
                dashboard.get("charts", [])
            ),
        }

    def check_reporting():

        capabilities = get_report_capabilities()

        formats = capabilities.get(
            "formats", []
        )

        if not {
            "pdf",
            "xlsx",
            "json",
        }.issubset(set(formats)):

            raise RuntimeError(
                "Reporting configuration is incomplete."
            )

        return {
            "version": capabilities.get(
                "version"
            ),
            "formats": formats,
        }

    run_check(
        "Backend API",
        lambda: {
            "framework": "FastAPI",
            "responsive": True,
        },
    )

    run_check(
        "System resources",
        check_resources,
    )

    run_check(
        "Software environment",
        get_software_environment,
    )

    run_check(
        "Reporting configuration",
        check_reporting,
    )

    if PROCESSING_LOCK.acquire(blocking=False):

        try:

            run_check(
                "SQL execution engine",
                check_sql,
            )

            run_check(
                "Analytical engine",
                check_analytics,
            )

        finally:

            PROCESSING_LOCK.release()

    else:

        for name in [
            "SQL execution engine",
            "Analytical engine",
        ]:

            checks.append({
                "name": name,
                "status": "skipped",
                "details": (
                    "Analytical engine is currently busy."
                ),
            })

    passed = sum(
        check["status"] == "passed"
        for check in checks
    )

    failed = sum(
        check["status"] == "failed"
        for check in checks
    )

    skipped = sum(
        check["status"] == "skipped"
        for check in checks
    )

    overall_status = (
        "degraded"
        if failed
        else "partial"
        if skipped
        else "healthy"
    )

    return {
        "status": overall_status,
        "total_checks": len(checks),
        "passed": passed,
        "failed": failed,
        "skipped": skipped,
        "checks": checks,
        "original_data_modified": False,
    }

# =========================================================
# PERSISTENT STORAGE MANAGEMENT API
# =========================================================

from backend.dataset_manager import (
    get_dataset_storage_information,
    clear_dataset_cache,
)

from backend.storage_engine import StorageError


@app.get("/api/storage/status")
def storage_status():

    try:

        information = get_dataset_storage_information()

        return {
            "status": "success",
            **information,
            "persistent_storage_enabled": True,
            "local_processing": True,
        }

    except (StorageError, OSError) as error:

        logger.exception(
            "Unable to retrieve storage information."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve storage information.",
        ) from error


@app.post("/api/storage/cache/clear")
def release_dataset_cache():

    if not PROCESSING_LOCK.acquire(blocking=False):

        raise HTTPException(
            status_code=429,
            detail=(
                "DataPrism AI is currently processing data. "
                "Please try again shortly."
            ),
        )

    try:

        result = clear_dataset_cache()

        return {
            **result,
            "message": (
                "Dataset cache cleared. "
                "Stored datasets remain available."
            ),
        }

    except Exception as error:

        logger.exception(
            "Unable to clear dataset cache."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to clear dataset cache.",
        ) from error

    finally:

        PROCESSING_LOCK.release()

# =========================================================
# PERSISTENT CONVERSATION API
# =========================================================

from contextlib import contextmanager
import threading

from backend.conversation_storage import (
    create_conversation,
    list_conversations,
    get_conversation,
    append_conversation_turn,
    get_conversation_history,
    rename_conversation,
    delete_conversation,
    get_conversation_storage_information,
    ConversationStorageError,
)


# =========================================================
# REQUEST MODELS
# =========================================================

class ConversationCreateRequest(BaseModel):

    title: str = Field(
        default="New conversation",
        min_length=1,
        max_length=120,
    )

    dataset_id: str | None = None


class ConversationRenameRequest(BaseModel):

    title: str = Field(
        min_length=1,
        max_length=120,
    )


class ConversationMessageRequest(BaseModel):

    question: str = Field(
        min_length=1,
        max_length=3000,
    )


# =========================================================
# CONVERSATION CONCURRENCY CONTROL
# =========================================================

ACTIVE_CONVERSATIONS = set()

ACTIVE_CONVERSATIONS_LOCK = threading.Lock()


@contextmanager
def conversation_operation(conversation_id):

    with ACTIVE_CONVERSATIONS_LOCK:

        if conversation_id in ACTIVE_CONVERSATIONS:

            raise HTTPException(
                status_code=409,
                detail=(
                    "This conversation is currently busy. "
                    "Please wait for the current request."
                ),
            )

        ACTIVE_CONVERSATIONS.add(
            conversation_id
        )

    try:

        yield

    finally:

        with ACTIVE_CONVERSATIONS_LOCK:

            ACTIVE_CONVERSATIONS.discard(
                conversation_id
            )


# =========================================================
# ERROR HANDLING
# =========================================================

def conversation_api_error(error):

    if isinstance(error, HTTPException):

        return error

    if isinstance(error, KeyError):

        return HTTPException(
            status_code=404,
            detail="Conversation not found.",
        )

    if isinstance(
        error,
        (ConversationStorageError, ValueError),
    ):

        return HTTPException(
            status_code=400,
            detail=str(error),
        )

    logger.exception(
        "Persistent conversation operation failed."
    )

    return HTTPException(
        status_code=500,
        detail="Unable to complete conversation operation.",
    )


# =========================================================
# CONVERSATION STORAGE STATUS
# =========================================================

@app.get("/api/conversations/status")
def conversation_storage_status():

    try:

        return get_conversation_storage_information()

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# LIST CONVERSATIONS
# =========================================================

@app.get("/api/conversations")
def conversation_library():

    try:

        conversations = list_conversations()

        return {
            "status": "success",
            "conversations": conversations,
            "total": len(conversations),
        }

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# CREATE CONVERSATION
# =========================================================

@app.post("/api/conversations")
def new_conversation(
    request: ConversationCreateRequest,
):

    try:

        dataset_name = None
        dataset_id = None

        if request.dataset_id:

            dataset = require_dataset(
                request.dataset_id
            )

            dataset_name = dataset[
                "metadata"
            ]["filename"]

            dataset_id = dataset[
                "metadata"
            ]["dataset_id"]

        return create_conversation(
            title=request.title,
            dataset_id=dataset_id,
            dataset_name=dataset_name,
        )

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# OPEN SAVED CONVERSATION
# =========================================================

@app.get("/api/conversations/{conversation_id}")
def open_conversation(conversation_id: str):

    try:

        return get_conversation(
            conversation_id
        )

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# RENAME CONVERSATION
# =========================================================

@app.patch("/api/conversations/{conversation_id}")
def update_conversation_title(
    conversation_id: str,
    request: ConversationRenameRequest,
):

    try:

        conversation = get_conversation(
            conversation_id
        )

        identifier = conversation[
            "conversation_id"
        ]

        with conversation_operation(identifier):

            return rename_conversation(
                identifier,
                request.title,
            )

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# DELETE CONVERSATION
# =========================================================

@app.delete("/api/conversations/{conversation_id}")
def remove_conversation(conversation_id: str):

    try:

        conversation = get_conversation(
            conversation_id
        )

        identifier = conversation[
            "conversation_id"
        ]

        with conversation_operation(identifier):

            return delete_conversation(
                identifier
            )

    except Exception as error:

        raise conversation_api_error(error) from error


# =========================================================
# SEND AND SAVE AI MESSAGE
# =========================================================

@app.post(
    "/api/conversations/{conversation_id}/messages"
)
def send_conversation_message(
    conversation_id: str,
    request: ConversationMessageRequest,
):

    question = request.question.strip()

    if not question:

        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty.",
        )

    try:

        conversation = get_conversation(
            conversation_id
        )

        identifier = conversation[
            "conversation_id"
        ]

        with conversation_operation(identifier):

            # Reload after acquiring the conversation guard.

            conversation = get_conversation(
                identifier
            )

            if conversation["message_count"] >= 500:

                raise HTTPException(
                    status_code=400,
                    detail=(
                        "Conversation message limit reached. "
                        "Start a new conversation."
                    ),
                )

            dataset_id = conversation[
                "dataset_id"
            ]

            dataset_name = (
                conversation["dataset_name"]
                or "Untitled Dataset"
            )

            df = None
            context = None

            if dataset_id:

                try:

                    dataset = require_dataset(
                        dataset_id
                    )

                except HTTPException as error:

                    if error.status_code == 404:

                        raise HTTPException(
                            status_code=409,
                            detail=(
                                "The dataset associated with "
                                "this conversation is no "
                                "longer available. You can "
                                "still view its saved history."
                            ),
                        ) from error

                    raise

                df = dataset["cleaned"]
                context = dataset["context"]

            history = get_conversation_history(
                identifier,
                limit=6,
            )

            # Protect expensive processing operations.

            if not PROCESSING_LOCK.acquire(
                blocking=False
            ):

                raise HTTPException(
                    status_code=429,
                    detail=(
                        "DataPrism AI is currently processing "
                        "another request. Please try again."
                    ),
                )

            try:

                response = ask_eclipse(
                    question=question,
                    df=df,
                    dataset_name=dataset_name,
                    history=history,
                    context=context,
                    dataset_id=dataset_id,
                )

                full_response = {
                    **response,
                    "dataset_id": dataset_id,
                    "question": question,
                }

                answer = full_response.get(
                    "answer"
                )

                if (
                    not isinstance(answer, str)
                    or not answer.strip()
                ):

                    raise ValueError(
                        "The assistant returned an empty answer."
                    )

                saved = append_conversation_turn(
                    conversation_id=identifier,
                    question=question,
                    answer=answer,
                    response=full_response,
                )

                return {
                    **full_response,
                    "conversation_id": identifier,
                    "conversation_title": saved["title"],
                    "message_count": saved["message_count"],
                    "saved": True,
                }

            finally:

                PROCESSING_LOCK.release()

    except Exception as error:

        raise conversation_api_error(error) from error
