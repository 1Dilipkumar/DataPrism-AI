
import os
import sys
import platform
import time

from datetime import datetime, timezone
from pathlib import Path
from importlib.metadata import version, PackageNotFoundError

import psutil


# ==================================================
# SYSTEM CONFIGURATION
# ==================================================

SYSTEM_VERSION = "1.0"

STARTED_AT = time.monotonic()

PROJECT_ROOT = Path(__file__).resolve().parent.parent

PROCESS = psutil.Process(os.getpid())


# ==================================================
# UTILITIES
# ==================================================

def bytes_to_mb(value):
    return round(value / (1024 ** 2), 2)


def bytes_to_gb(value):
    return round(value / (1024 ** 3), 2)


def utc_timestamp():
    return datetime.now(
        timezone.utc
    ).isoformat()


def package_version(package):
    try:
        return version(package)

    except PackageNotFoundError:
        return "Not installed"


def utilization_status(percentage):
    if percentage >= 90:
        return "critical"

    if percentage >= 75:
        return "high"

    if percentage >= 50:
        return "moderate"

    return "normal"


# ==================================================
# HARDWARE MONITORING
# ==================================================

def get_cpu_metrics():

    percentage = round(
        psutil.cpu_percent(interval=0.1),
        2,
    )

    return {
        "usage_percentage": percentage,
        "physical_cores": psutil.cpu_count(
            logical=False
        ),
        "logical_cores": psutil.cpu_count(
            logical=True
        ),
        "architecture": platform.machine(),
        "status": utilization_status(
            percentage
        ),
    }


def get_memory_metrics():

    memory = psutil.virtual_memory()

    swap = psutil.swap_memory()

    return {
        "total_gb": bytes_to_gb(
            memory.total
        ),
        "used_gb": bytes_to_gb(
            memory.total - memory.available
        ),
        "available_gb": bytes_to_gb(
            memory.available
        ),
        "usage_percentage": round(
            memory.percent,
            2,
        ),
        "swap_total_gb": bytes_to_gb(
            swap.total
        ),
        "swap_used_gb": bytes_to_gb(
            swap.used
        ),
        "swap_usage_percentage": round(
            swap.percent,
            2,
        ),
        "status": utilization_status(
            memory.percent
        ),
    }


def get_disk_metrics():

    disk = psutil.disk_usage(
        str(PROJECT_ROOT)
    )

    return {
        "total_gb": bytes_to_gb(
            disk.total
        ),
        "used_gb": bytes_to_gb(
            disk.used
        ),
        "free_gb": bytes_to_gb(
            disk.free
        ),
        "usage_percentage": round(
            disk.percent,
            2,
        ),
        "status": utilization_status(
            disk.percent
        ),
    }


# ==================================================
# APPLICATION RESOURCE MONITORING
# ==================================================

def get_application_metrics():

    memory = PROCESS.memory_info()

    cpu_percentage = PROCESS.cpu_percent(
        interval=0.1
    )

    return {
        "backend_memory_mb": bytes_to_mb(
            memory.rss
        ),
        "backend_cpu_percentage": round(
            cpu_percentage,
            2,
        ),
        "threads": PROCESS.num_threads(),
        "monitoring_uptime_seconds": round(
            time.monotonic() - STARTED_AT,
            2,
        ),
        "process_status": PROCESS.status(),
        "scope": "Current FastAPI backend process",
    }


# ==================================================
# BATTERY MONITORING
# ==================================================

def get_battery_metrics():

    try:
        battery = psutil.sensors_battery()

        if battery is None:
            return {
                "available": False,
            }

        return {
            "available": True,
            "percentage": round(
                battery.percent,
                2,
            ),
            "charging": battery.power_plugged,
        }

    except (
        AttributeError,
        NotImplementedError,
        OSError,
    ):
        return {
            "available": False,
        }


# ==================================================
# RESOURCE RECOMMENDATIONS
# ==================================================

def generate_resource_recommendations(
    cpu,
    memory,
    disk,
    battery,
):

    recommendations = []

    if memory["usage_percentage"] >= 85:

        recommendations.append({
            "severity": "warning",
            "category": "memory",
            "title": "High memory utilization",
            "message": (
                "Consider closing unused applications "
                "or removing inactive datasets before "
                "running resource-intensive analyses."
            ),
        })

    if cpu["usage_percentage"] >= 90:

        recommendations.append({
            "severity": "warning",
            "category": "cpu",
            "title": "High sampled CPU utilization",
            "message": (
                "Allow current operations to finish "
                "before starting another intensive task."
            ),
        })

    if disk["free_gb"] < 10:

        recommendations.append({
            "severity": "warning",
            "category": "storage",
            "title": "Low available disk space",
            "message": (
                "Review available storage before "
                "uploading large datasets or installing "
                "additional AI models."
            ),
        })

    if memory["swap_used_gb"] >= 2:

        recommendations.append({
            "severity": "info",
            "category": "memory",
            "title": "Swap memory in use",
            "message": (
                "The operating system is using disk-backed "
                "memory. This may affect performance during "
                "large analytical operations."
            ),
        })

    if (
        battery.get("available")
        and battery.get("percentage", 100) <= 20
        and not battery.get("charging")
    ):

        recommendations.append({
            "severity": "info",
            "category": "battery",
            "title": "Low battery level",
            "message": (
                "Connect the power adapter before "
                "running long analytical operations."
            ),
        })

    return recommendations


# ==================================================
# SYSTEM RESOURCE SNAPSHOT
# ==================================================

def get_system_resources():

    cpu = get_cpu_metrics()

    memory = get_memory_metrics()

    disk = get_disk_metrics()

    application = get_application_metrics()

    battery = get_battery_metrics()

    recommendations = (
        generate_resource_recommendations(
            cpu,
            memory,
            disk,
            battery,
        )
    )

    return {
        "status": "success",
        "timestamp": utc_timestamp(),
        "cpu": cpu,
        "memory": memory,
        "disk": disk,
        "application": application,
        "battery": battery,
        "recommendations": recommendations,
        "monitoring_version": SYSTEM_VERSION,
    }


# ==================================================
# SOFTWARE ENVIRONMENT
# ==================================================

def get_software_environment():

    packages = {
        "FastAPI": "fastapi",
        "Uvicorn": "uvicorn",
        "Pandas": "pandas",
        "NumPy": "numpy",
        "DuckDB": "duckdb",
        "SQLGlot": "sqlglot",
        "Scikit-learn": "scikit-learn",
        "SciPy": "scipy",
        "Statsmodels": "statsmodels",
        "OpenAI Client": "openai",
        "ReportLab": "reportlab",
        "OpenPyXL": "openpyxl",
        "Pydantic": "pydantic",
        "Psutil": "psutil",
    }

    dependencies = [
        {
            "name": display_name,
            "package": package,
            "version": package_version(
                package
            ),
        }
        for display_name, package
        in packages.items()
    ]

    return {
        "status": "success",
        "timestamp": utc_timestamp(),
        "platform": {
            "operating_system": platform.system(),
            "os_version": (
                platform.mac_ver()[0]
                if platform.system() == "Darwin"
                else platform.release()
            ),
            "architecture": platform.machine(),
            "python_version": (
                platform.python_version()
            ),
            "python_implementation": (
                platform.python_implementation()
            ),
            "virtual_environment": (
                sys.prefix != sys.base_prefix
            ),
        },
        "dependencies": dependencies,
    }


# ==================================================
# APPLICATION INFORMATION
# ==================================================

def get_application_information():

    return {
        "application": {
            "name": "DataPrism AI",
            "description": (
                "Universal Data Intelligence Platform"
            ),
            "release_stage": "Development",
            "monitoring_version": SYSTEM_VERSION,
        },
        "architecture": {
            "frontend": "React and TypeScript",
            "backend": "FastAPI",
            "ai_provider": "Ollama",
            "sql_engine": "SQLite",
            "analytics": "Pandas and NumPy",
            "machine_learning": "Scikit-learn",
            "forecasting": "Statsmodels",
            "visualization": "Plotly and Three.js",
            "reporting": "ReportLab and OpenPyXL",
        },
        "data_handling": {
            "processing": "Local",
            "dataset_storage": "Persistent local storage",
            "persistent_storage": True,
            "dataset_storage_engine": "Parquet and original files",
            "conversation_storage": "SQLite",
            "conversation_persistence": True,
            "automatic_session_restoration": True,
            "dataset_cache_strategy": "Least recently used",
            "maximum_cached_datasets": 2,
            "maximum_stored_datasets": 50,
            "maximum_saved_conversations": 200,
            "application_level_encryption": False,
            "deployment_scope": "Single-user local deployment",
            "authentication_enabled": False,
            "original_dataset_preserved": True,
            "sql_read_only": True,
            "external_ai_required": False,
        },
        "monitoring": {
            "recommended_refresh_seconds": 10,
            "cpu_scope": "Host system",
            "memory_scope": "Host system",
            "disk_scope": "Project filesystem",
            "application_scope": (
                "Current FastAPI backend process"
            ),
        },
    }
