
"""Persistent local storage for DataPrism AI."""

from __future__ import annotations

import json
import logging
import os
import shutil
import tempfile
import threading
import uuid

from pathlib import Path
from datetime import datetime, timezone

import pandas as pd


# =========================================================
# STORAGE CONFIGURATION
# =========================================================

logger = logging.getLogger(__name__)

STORAGE_VERSION = 1

DEFAULT_STORAGE_ROOT = (
    Path.home()
    / "Library"
    / "Application Support"
    / "Eclipse AI"
)

STORAGE_ROOT = Path(
    os.environ.get(
        "ECLIPSE_STORAGE_DIR",
        str(DEFAULT_STORAGE_ROOT),
    )
).expanduser().resolve()

DATASET_DIRECTORY = STORAGE_ROOT / "datasets"

MAX_STORED_DATASETS = 50

MAX_STORAGE_BYTES = 2 * 1024 * 1024 * 1024

MIN_FREE_DISK_BYTES = 1024 * 1024 * 1024

STORAGE_LOCK = threading.RLock()

REQUIRED_DATASET_KEYS = {
    "metadata",
    "raw",
    "cleaned",
    "raw_context",
    "context",
    "cleaning_report",
    "dashboard",
}


# =========================================================
# STORAGE ERRORS
# =========================================================

class StorageError(RuntimeError):
    """Persistent storage operation failed."""


# =========================================================
# STORAGE INITIALIZATION
# =========================================================

def initialize_storage():

    with STORAGE_LOCK:

        STORAGE_ROOT.mkdir(
            parents=True,
            exist_ok=True,
            mode=0o700,
        )

        DATASET_DIRECTORY.mkdir(
            parents=True,
            exist_ok=True,
            mode=0o700,
        )

    return STORAGE_ROOT


# =========================================================
# SAFE DATASET PATHS
# =========================================================

def validate_dataset_id(dataset_id):

    try:
        parsed = uuid.UUID(str(dataset_id))

    except (ValueError, TypeError, AttributeError) as error:

        raise StorageError(
            "Invalid dataset identifier."
        ) from error

    return str(parsed)


def dataset_path(dataset_id):

    identifier = validate_dataset_id(dataset_id)

    path = DATASET_DIRECTORY / identifier

    if path.is_symlink():

        raise StorageError(
            "Symbolic dataset paths are not supported."
        )

    return path


# =========================================================
# JSON STORAGE
# =========================================================

def write_json(path, data):

    with Path(path).open(
        "w",
        encoding="utf-8",
    ) as file:

        json.dump(
            data,
            file,
            ensure_ascii=False,
            allow_nan=False,
            indent=2,
        )

        file.flush()

        os.fsync(file.fileno())


def read_json(path):

    with Path(path).open(
        "r",
        encoding="utf-8",
    ) as file:

        return json.load(file)


# =========================================================
# STORAGE CAPACITY
# =========================================================

def directory_size(path):

    total = 0

    for item in Path(path).rglob("*"):

        if item.is_file() and not item.is_symlink():

            total += item.stat().st_size

    return total


def get_storage_usage():

    initialize_storage()

    with STORAGE_LOCK:

        dataset_count = 0

        for path in DATASET_DIRECTORY.iterdir():

            if (
                path.is_dir()
                and not path.is_symlink()
                and (path / "manifest.json").is_file()
            ):

                dataset_count += 1

        used_bytes = directory_size(
            DATASET_DIRECTORY
        )

        disk = shutil.disk_usage(STORAGE_ROOT)

        return {
            "storage_mode": "persistent_local",
            "storage_version": STORAGE_VERSION,
            "dataset_count": dataset_count,
            "maximum_datasets": MAX_STORED_DATASETS,
            "used_bytes": used_bytes,
            "maximum_storage_bytes": MAX_STORAGE_BYTES,
            "free_disk_bytes": disk.free,
            "original_data_preserved": True,
            "external_storage_required": False,
        }


# =========================================================
# DATAFRAME SERIALIZATION
# =========================================================


# Adaptive dataframe serialization.
# Parquet remains the preferred storage format.
# Typed JSON is used only when exact Parquet storage fails.

import math
import numpy as np


def encode_scalar(value):

    if value is None:
        return ["none", None]

    if value is pd.NA:
        return ["pd_na", None]

    if value is pd.NaT:
        return ["nat", None]

    if isinstance(value, np.generic):
        value = value.item()

    if isinstance(value, bool):
        return ["bool", value]

    if isinstance(value, int):
        return ["int", str(value)]

    if isinstance(value, float):
        return ["float", value.hex()]

    if isinstance(value, str):
        return ["str", value]

    if isinstance(value, pd.Timestamp):
        return ["timestamp", value.isoformat()]

    if isinstance(value, datetime):
        return ["datetime", value.isoformat()]

    if isinstance(value, bytes):
        return ["bytes", value.hex()]

    raise StorageError(
        f"Unsupported scalar type: {type(value).__name__}"
    )


def decode_scalar(item):

    kind, value = item

    if kind == "none":
        return None

    if kind == "pd_na":
        return pd.NA

    if kind == "nat":
        return pd.NaT

    if kind == "bool":
        return bool(value)

    if kind == "int":
        return int(value)

    if kind == "float":
        return float.fromhex(value)

    if kind == "str":
        return str(value)

    if kind == "timestamp":
        return pd.Timestamp(value)

    if kind == "datetime":
        return datetime.fromisoformat(value)

    if kind == "bytes":
        return bytes.fromhex(value)

    raise StorageError(
        f"Unsupported stored scalar type: {kind}"
    )


def encode_index(index):

    if isinstance(index, pd.RangeIndex):

        return {
            "kind": "range",
            "start": index.start,
            "stop": index.stop,
            "step": index.step,
            "name": encode_scalar(index.name),
        }

    if isinstance(index, pd.MultiIndex):

        raise StorageError(
            "MultiIndex fallback storage is not supported."
        )

    return {
        "kind": "standard",
        "dtype": str(index.dtype),
        "name": encode_scalar(index.name),
        "values": [
            encode_scalar(value)
            for value in index
        ],
    }


def decode_index(payload):

    name = decode_scalar(payload["name"])

    if payload["kind"] == "range":

        return pd.RangeIndex(
            start=payload["start"],
            stop=payload["stop"],
            step=payload["step"],
            name=name,
        )

    if payload["kind"] != "standard":

        raise StorageError("Unknown index format.")

    return pd.Index(
        [
            decode_scalar(value)
            for value in payload["values"]
        ],
        dtype=payload["dtype"],
        name=name,
    )


def save_typed_dataframe(df, destination):

    columns = []

    # Use positional access to preserve duplicate labels.

    for position in range(len(df.columns)):

        series = df.iloc[:, position]

        columns.append({
            "dtype": str(series.dtype),
            "values": [
                encode_scalar(value)
                for value in series
            ],
        })

    payload = {
        "format": "eclipse_typed_dataframe",
        "version": 1,
        "index": encode_index(df.index),
        "column_index": encode_index(df.columns),
        "columns": columns,
    }

    write_json(destination, payload)


def load_typed_dataframe(path):

    payload = read_json(path)

    if (
        payload.get("format")
        != "eclipse_typed_dataframe"
        or payload.get("version") != 1
    ):

        raise StorageError(
            "Unsupported typed dataframe format."
        )

    index = decode_index(payload["index"])

    column_index = decode_index(
        payload["column_index"]
    )

    series_list = []

    for column in payload["columns"]:

        values = [
            decode_scalar(value)
            for value in column["values"]
        ]

        series = pd.Series(
            values,
            dtype=column["dtype"],
            index=index,
        )

        series_list.append(series)

    if series_list:

        df = pd.concat(series_list, axis=1)

    else:

        df = pd.DataFrame(index=index)

    df.columns = column_index

    return df


def validate_dataframe_restoration(original, restored):

    pd.testing.assert_frame_equal(
        original,
        restored,
        check_dtype=True,
        check_exact=True,
        check_index_type="equiv",
        check_column_type=True,
    )

    # Additional checks for mixed object columns.

    for position in range(len(original.columns)):

        left = original.iloc[:, position]
        right = restored.iloc[:, position]

        if left.dtype == object:

            for before, after in zip(left, right):

                if encode_scalar(before) != encode_scalar(after):

                    raise StorageError(
                        "Object value or type changed during storage."
                    )


def save_dataframe(df, destination):

    if not isinstance(df, pd.DataFrame):

        raise StorageError(
            "Invalid dataframe supplied for storage."
        )

    destination = Path(destination)

    # Keep the original storage layout compatible.
    # Fallback files use an explicit .typed.json suffix.

    fallback = destination.with_suffix(".typed.json")

    try:

        df.to_parquet(
            destination,
            engine="pyarrow",
            compression="zstd",
            index=True,
        )

        restored = pd.read_parquet(
            destination,
            engine="pyarrow",
        )

        validate_dataframe_restoration(
            df,
            restored,
        )

        fallback.unlink(missing_ok=True)

        return "parquet"

    except Exception:

        destination.unlink(missing_ok=True)

    try:

        save_typed_dataframe(
            df,
            fallback,
        )

        restored = load_typed_dataframe(
            fallback
        )

        validate_dataframe_restoration(
            df,
            restored,
        )

        return "typed_json"

    except Exception as error:

        fallback.unlink(missing_ok=True)

        raise StorageError(
            "Neither storage format could preserve "
            "the dataframe exactly."
        ) from error


def load_dataframe(path):

    path = Path(path)

    fallback = path.with_suffix(".typed.json")

    try:

        if path.is_symlink() or fallback.is_symlink():

            raise StorageError(
                "Symbolic dataframe paths are not supported."
            )

        if path.is_file():

            return pd.read_parquet(
                path,
                engine="pyarrow",
            )

        if fallback.is_file():

            return load_typed_dataframe(
                fallback
            )

        raise StorageError(
            "Stored dataframe file is missing."
        )

    except Exception as error:

        raise StorageError(
            "Unable to restore stored dataframe."
        ) from error


# =========================================================
# SAVE DATASET
# =========================================================

def save_dataset(dataset, original_content):

    initialize_storage()

    if not REQUIRED_DATASET_KEYS.issubset(dataset):

        raise StorageError(
            "Dataset is missing required storage fields."
        )

    if not isinstance(
        original_content,
        (bytes, bytearray),
    ):

        raise StorageError(
            "Original uploaded content is required."
        )

    metadata = dataset["metadata"]

    identifier = validate_dataset_id(
        metadata["dataset_id"]
    )

    destination = dataset_path(identifier)

    with STORAGE_LOCK:

        if destination.exists():

            raise StorageError(
                "Dataset identifier already exists."
            )

        usage = get_storage_usage()

        if (
            usage["dataset_count"]
            >= MAX_STORED_DATASETS
        ):

            raise StorageError(
                "Persistent dataset library is full."
            )

        if (
            usage["used_bytes"]
            >= MAX_STORAGE_BYTES
        ):

            raise StorageError(
                "Persistent storage limit reached."
            )

        if (
            usage["free_disk_bytes"]
            < MIN_FREE_DISK_BYTES
        ):

            raise StorageError(
                "Insufficient free disk space."
            )

        temporary = Path(
            tempfile.mkdtemp(
                prefix=".pending-",
                dir=DATASET_DIRECTORY,
            )
        )

        try:

            # Preserve exact uploaded file bytes.

            original_path = (
                temporary / "original.bin"
            )

            with original_path.open("wb") as file:

                file.write(original_content)

                file.flush()

                os.fsync(file.fileno())

            # Preserve raw and cleaned dataframe values.

            save_dataframe(
                dataset["raw"],
                temporary / "raw.parquet",
            )

            save_dataframe(
                dataset["cleaned"],
                temporary / "cleaned.parquet",
            )

            # Store existing intelligence results.

            payload = {
                "metadata": metadata,
                "raw_context": dataset["raw_context"],
                "context": dataset["context"],
                "cleaning_report": dataset[
                    "cleaning_report"
                ],
                "dashboard": dataset["dashboard"],
            }

            write_json(
                temporary / "dataset.json",
                payload,
            )

            manifest = {
                "storage_version": STORAGE_VERSION,
                "dataset_id": identifier,
                "stored_at": datetime.now(
                    timezone.utc
                ).isoformat(),
                "metadata": metadata,
            }

            write_json(
                temporary / "manifest.json",
                manifest,
            )

            final_usage = directory_size(
                DATASET_DIRECTORY
            )

            if final_usage > MAX_STORAGE_BYTES:

                raise StorageError(
                    "Saving this dataset would exceed "
                    "the persistent storage limit."
                )

            if (
                shutil.disk_usage(STORAGE_ROOT).free
                < MIN_FREE_DISK_BYTES
            ):

                raise StorageError(
                    "Insufficient remaining disk space."
                )

            # Publish the complete dataset atomically.

            os.replace(
                temporary,
                destination,
            )

            return {
                "dataset_id": identifier,
                "status": "saved",
                "storage_mode": "persistent_local",
                "storage_bytes": directory_size(
                    destination
                ),
            }

        except Exception as error:

            if temporary.exists():

                shutil.rmtree(
                    temporary,
                    ignore_errors=True,
                )

            if isinstance(error, StorageError):

                raise

            raise StorageError(
                "Unable to save dataset."
            ) from error


# =========================================================
# LIST STORED DATASETS
# =========================================================

def list_stored_datasets():

    initialize_storage()

    records = []

    with STORAGE_LOCK:

        for path in DATASET_DIRECTORY.iterdir():

            if (
                not path.is_dir()
                or path.is_symlink()
                or path.name.startswith(".")
            ):

                continue

            try:

                identifier = validate_dataset_id(
                    path.name
                )

                manifest = read_json(
                    path / "manifest.json"
                )

                if (
                    manifest["storage_version"]
                    != STORAGE_VERSION
                ):

                    raise StorageError(
                        "Unsupported storage version."
                    )

                if (
                    manifest["dataset_id"]
                    != identifier
                ):

                    raise StorageError(
                        "Dataset identifier mismatch."
                    )

                records.append(
                    manifest["metadata"]
                )

            except Exception:

                logger.warning(
                    "Unable to read stored dataset: %s",
                    path.name,
                    exc_info=True,
                )

    return sorted(
        records,
        key=lambda item: item.get(
            "created_at",
            "",
        ),
        reverse=True,
    )


# =========================================================
# RESTORE DATASET
# =========================================================

def load_dataset(dataset_id):

    initialize_storage()

    path = dataset_path(dataset_id)

    with STORAGE_LOCK:

        if not path.is_dir():

            raise KeyError("Dataset not found.")

        try:

            manifest = read_json(
                path / "manifest.json"
            )

            if (
                manifest["storage_version"]
                != STORAGE_VERSION
            ):

                raise StorageError(
                    "Unsupported storage version."
                )

            payload = read_json(
                path / "dataset.json"
            )

            if (
                payload["metadata"]["dataset_id"]
                != validate_dataset_id(dataset_id)
            ):

                raise StorageError(
                    "Stored dataset identifier mismatch."
                )

            payload["raw"] = load_dataframe(
                path / "raw.parquet"
            )

            payload["cleaned"] = load_dataframe(
                path / "cleaned.parquet"
            )

            if not REQUIRED_DATASET_KEYS.issubset(
                payload
            ):

                raise StorageError(
                    "Stored dataset is incomplete."
                )

            return payload

        except StorageError:

            raise

        except Exception as error:

            raise StorageError(
                "Unable to restore dataset."
            ) from error


# =========================================================
# RESTORE ORIGINAL UPLOAD
# =========================================================

def load_original_content(dataset_id):

    path = dataset_path(dataset_id)

    with STORAGE_LOCK:

        if not path.is_dir():

            raise KeyError("Dataset not found.")

        return (
            path / "original.bin"
        ).read_bytes()


# =========================================================
# DELETE STORED DATASET
# =========================================================

def delete_stored_dataset(dataset_id):

    initialize_storage()

    identifier = validate_dataset_id(dataset_id)

    path = dataset_path(identifier)

    with STORAGE_LOCK:

        if not path.is_dir():

            raise KeyError("Dataset not found.")

        try:

            shutil.rmtree(path)

        except OSError as error:

            raise StorageError(
                "Unable to delete stored dataset."
            ) from error

    return {
        "dataset_id": identifier,
        "status": "deleted",
    }
