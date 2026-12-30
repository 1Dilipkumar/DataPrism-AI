
"""Dataset ingestion and persistent management for DataPrism AI."""

from __future__ import annotations

import io
import json
import uuid
import threading

from collections import OrderedDict
from pathlib import Path
from datetime import datetime, timezone

import pandas as pd

from backend.dataset_engine import understand_dataset
from backend.cleaning_engine import clean_dataset
from backend.analytics_engine import generate_dashboard

from backend.storage_engine import (
    initialize_storage,
    save_dataset,
    load_dataset,
    list_stored_datasets,
    delete_stored_dataset,
    get_storage_usage,
    StorageError,
    MAX_STORED_DATASETS,
)


# =========================================================
# DATASET CONFIGURATION
# =========================================================

SUPPORTED_EXTENSIONS = {
    ".csv",
    ".xlsx",
    ".xls",
}

MAX_FILE_SIZE = 25 * 1024 * 1024

MAX_ROWS = 250_000
MAX_COLUMNS = 200
MAX_CELLS = 5_000_000

MAX_DATASETS = MAX_STORED_DATASETS

MAX_CACHED_DATASETS = 2

DATASETS = OrderedDict()

DATASET_LOCK = threading.RLock()

PROCESSING_LOCK = threading.Lock()

initialize_storage()


# =========================================================
# INTELLIGENT MEMORY CACHE
# =========================================================

def cache_dataset(dataset_id, dataset):

    with DATASET_LOCK:

        DATASETS[dataset_id] = dataset

        DATASETS.move_to_end(dataset_id)

        while len(DATASETS) > MAX_CACHED_DATASETS:

            evicted_id, _ = DATASETS.popitem(last=False)
            from backend.sql_engine import clear_sql_cache
            clear_sql_cache(evicted_id)

    return dataset


def clear_dataset_cache():

    with DATASET_LOCK:

        released = len(DATASETS)

        DATASETS.clear()
        from backend.sql_engine import clear_sql_cache
        clear_sql_cache()

    return {
        "status": "cleared",
        "released_datasets": released,
        "persistent_data_preserved": True,
    }


def get_cache_information():

    with DATASET_LOCK:

        from backend.sql_engine import sql_cache_information
        information = {'cached_datasets': len(DATASETS), 'maximum_cached_datasets': MAX_CACHED_DATASETS, 'strategy': 'least_recently_used', 'persistent_storage_enabled': True}
        information["sql_cache"] = sql_cache_information()
        return information


# =========================================================
# DATASET INGESTION
# =========================================================

def read_dataset(filename: str, content: bytes):

    extension = Path(filename).suffix.lower()

    if extension not in SUPPORTED_EXTENSIONS:

        raise ValueError(
            "Unsupported format. Upload CSV, XLSX or XLS."
        )

    if not content:

        raise ValueError(
            "The uploaded file is empty."
        )

    if len(content) > MAX_FILE_SIZE:

        raise ValueError(
            "Maximum file size is 25 MB."
        )

    if extension == ".csv":

        last_error = None

        for encoding in [
            "utf-8-sig",
            "cp1252",
            "latin-1",
        ]:

            try:

                df = pd.read_csv(
                    io.BytesIO(content),
                    encoding=encoding,
                    nrows=MAX_ROWS + 1,
                    keep_default_na=False,
                    na_values=[""],
                )

                break

            except UnicodeDecodeError as error:

                last_error = error

        else:

            raise ValueError(
                "Unable to decode CSV file."
            ) from last_error

    else:

        df = pd.read_excel(
            io.BytesIO(content),
            sheet_name=0,
            nrows=MAX_ROWS + 1,
            keep_default_na=False,
            na_values=[""],
        )

    if len(df.columns) == 0:

        raise ValueError(
            "Dataset contains no columns."
        )

    if len(df) == 0:

        raise ValueError(
            "Dataset contains no records."
        )

    if len(df) > MAX_ROWS:

        raise ValueError(
            f"Dataset exceeds {MAX_ROWS:,} rows."
        )

    if len(df.columns) > MAX_COLUMNS:

        raise ValueError(
            f"Dataset exceeds {MAX_COLUMNS} columns."
        )

    if df.size > MAX_CELLS:

        raise ValueError(
            f"Dataset exceeds {MAX_CELLS:,} cells."
        )

    return df


# =========================================================
# JSON-SAFE DATA PREVIEW
# =========================================================

def dataframe_preview(df, limit=50):

    return {
        "columns": [
            str(column)
            for column in df.columns
        ],

        "rows": json.loads(
            df.head(limit).to_json(
                orient="values",
                date_format="iso",
            )
        ),

        "total_rows": int(len(df)),

        "preview_rows": min(
            limit,
            len(df),
        ),
    }


# =========================================================
# COMPLETE DATA PROCESSING PIPELINE
# =========================================================

def process_dataset(
    filename: str,
    content: bytes,
    remove_duplicates: bool = False,
    normalize_missing_tokens: bool = False,
):

    with PROCESSING_LOCK:

        usage = get_storage_usage()

        if usage["dataset_count"] >= MAX_DATASETS:

            raise ValueError(
                "Persistent dataset library is full. "
                "Delete an existing dataset first."
            )

        # Read original dataset.

        raw = read_dataset(
            filename,
            content,
        )

        raw_context = understand_dataset(
            raw,
            filename,
        )

        # Apply approved cleaning operations.

        cleaned, cleaning_report = clean_dataset(
            raw,
            dataset_name=filename,
            remove_duplicates=remove_duplicates,
            normalize_missing_tokens=(
                normalize_missing_tokens
            ),
        )

        # Understand cleaned dataset.

        context = understand_dataset(
            cleaned,
            filename,
        )

        # Generate analytical dashboard.

        dashboard = generate_dashboard(
            cleaned,
            filename,
        )

        dataset_id = str(uuid.uuid4())

        metadata = {
            "dataset_id": dataset_id,
            "filename": filename,
            "file_size_bytes": len(content),
            "created_at": datetime.now(
                timezone.utc
            ).isoformat(),
            "domain": context["domain"]["domain"],
            "rows": int(len(cleaned)),
            "columns": int(len(cleaned.columns)),
            "status": "ready",
            "storage_mode": "persistent_local",
        }

        dataset = {
            "metadata": metadata,
            "raw": raw,
            "cleaned": cleaned,
            "raw_context": raw_context,
            "context": context,
            "cleaning_report": cleaning_report,
            "dashboard": dashboard,
        }

        # Prepare response before publishing the dataset.

        response = {
            **metadata,
            "context": context,
            "cleaning_report": cleaning_report,
            "dashboard": dashboard,
            "preview": dataframe_preview(cleaned),
        }

        # Save to disk before adding to the memory cache.

        with DATASET_LOCK:

            try:

                save_dataset(
                    dataset,
                    original_content=content,
                )

            except StorageError as error:

                raise ValueError(
                    str(error)
                ) from error

            cache_dataset(
                dataset_id,
                dataset,
            )

        return response


# =========================================================
# LIST DATASETS
# =========================================================

def list_datasets():

    return list_stored_datasets()


# =========================================================
# RETRIEVE DATASET
# =========================================================

def get_dataset(dataset_id):

    with DATASET_LOCK:

        if dataset_id in DATASETS:

            DATASETS.move_to_end(
                dataset_id
            )

            return DATASETS[dataset_id]

        # Restore from persistent storage when needed.

        try:

            dataset = load_dataset(
                dataset_id
            )

        except StorageError as error:

            raise ValueError(
                str(error)
            ) from error

        return cache_dataset(
            dataset_id,
            dataset,
        )


# =========================================================
# DELETE DATASET
# =========================================================

def delete_dataset(dataset_id):

    with DATASET_LOCK:

        try:

            result = delete_stored_dataset(
                dataset_id
            )

        except StorageError as error:

            raise ValueError(
                str(error)
            ) from error

        DATASETS.pop(dataset_id, None)
        from backend.sql_engine import clear_sql_cache
        clear_sql_cache(dataset_id)

        return result


# =========================================================
# STORAGE INFORMATION
# =========================================================

def get_dataset_storage_information():

    return {
        **get_storage_usage(),
        **get_cache_information(),
    }
