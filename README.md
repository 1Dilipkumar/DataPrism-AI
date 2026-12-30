# DataPrism AI v1.0

**See Beyond the Data.**

Universal AI Data Intelligence Platform

## Overview

DataPrism AI, formerly Eclipse AI, is a local-first
data intelligence platform that enables users to
understand, clean, visualize and analyze datasets
through natural-language conversations, interactive
dashboards, SQL and predictive analytics.

## Core Features

- Interactive 3D application overview
- Natural-language AI data analysis
- Automatic dataset domain identification
- CSV and Excel dataset ingestion
- Conservative data cleaning and quality assessment
- Domain-adaptive dashboards and filters
- Secure read-only SQL Studio
- Time-series forecasting
- Anomaly detection
- Correlation analysis
- Regression and classification
- PDF, Excel and JSON report generation
- Persistent local dataset storage
- Persistent conversation history
- Automatic session restoration
- One-click startup and shutdown

## Supported Analytical Domains

- Sales
- Human Resources
- Finance
- Education
- Healthcare
- Marketing
- Supply Chain
- General Analytics

These domains have been validated using synthetic
analytical test cases. Other datasets may require
additional semantic clarification.

## Technology Stack

Frontend:
React, TypeScript, Vite, Tailwind CSS, Plotly,
Three.js, React Three Fiber and CodeMirror.

Backend:
Python 3.12, FastAPI, Pandas, NumPy,
SQLite and SQLGlot.

Artificial Intelligence:
Ollama with Qwen 2.5 3B.

Machine Learning:
Scikit-learn and Statsmodels.

Storage:
Parquet, typed JSON, SQLite and original files.

Reporting:
ReportLab and OpenPyXL.

## Installation

### Prerequisites

- Python 3.12
- Node.js and npm
- Ollama
- Git

### Clone the repository

    git clone https://github.com/1Dilipkumar/DataPrism-AI.git
    cd DataPrism-AI

### Configure the Python backend

    python3.12 -m venv .venv-eclipse
    source .venv-eclipse/bin/activate
    python -m pip install --upgrade pip
    python -m pip install -r backend/requirements.txt

### Install frontend dependencies

    cd frontend
    npm ci
    cd ..

### Configure local AI

Install Ollama from https://ollama.com and start it.

    ollama pull qwen2.5:3b

The current default model is Qwen 2.5 3B.
No paid AI API key is required.

### Platform compatibility

The existing launcher scripts target macOS.
Windows and Linux installation have not yet
been independently validated.

### Branding transition

DataPrism AI is the successor to Eclipse AI.
Existing launcher names, internal identifiers and
storage paths are retained to preserve compatibility
with existing local data.

## Launch Application

From the project directory:

    ./"Launch DataPrism AI.command"

Application URL:

    http://127.0.0.1:5173

Backend API:

    http://127.0.0.1:8000

API Documentation:

    http://127.0.0.1:8000/docs

## Stop Application

    ./"Stop DataPrism AI.command"

Ollama remains running for other local applications.

## Local Storage

Default storage location:

    ~/Library/Application Support/Eclipse AI

Datasets and conversations persist across restarts.

Original uploaded files are preserved.
Clearing the memory cache does not delete saved data.

## Application Limits

- Maximum upload size: 25 MB
- Maximum dataset rows: 250,000
- Maximum dataset columns: 200
- Maximum dataset cells: 5,000,000
- Maximum stored datasets: 50
- Dataset storage capacity: 2 GiB
- Maximum saved conversations: 200
- Maximum messages per conversation: 500
- Maximum SQL result rows: 500

## Validation Summary

- Final system verification: 21/21 passed
- Advanced conversational tests: 7/7 passed
- Cross-domain analytical responses:
  21/21 correct after manual review
- Adaptive storage format tests: 5/5 passed
- Storage lifecycle tests: 4/4 passed
- Cross-domain dashboard tests: 8/8 passed
- Messy dataset tests: 12/12 passed
- Local security regression tests: 26/26 passed
- Frontend production build: successful
- Startup and shutdown tests: successful
- Persistent dataset and conversation restoration:
  successful

## Performance

Main JavaScript bundle:
Reduced from 1013.65 kB to 409.37 kB.

Plotly JavaScript bundle:
Reduced from 4670.72 kB to 1172.58 kB.

Visualization modules are loaded on demand.

## Security and Privacy

- Local processing
- Loopback-only application services
- Read-only SQL execution
- Browser origin validation
- Trusted host validation
- Original dataset preservation
- No paid external AI API required

## Known Limitations

- Intended for single-user local operation.
- Multi-user authentication is not implemented.
- Application-level encryption is not implemented.
- AI-generated analytical queries can contain errors.
- Analytical results should be independently verified.
- Some specialized data types are unsupported.
- Large visualization bundles remain.
- Vite configuration contains a deprecation warning.
- The launcher uses the frontend development server.
- Not packaged as a standalone macOS executable.
- Public commercial deployment requires further work.

## Release Status

Version: 1.0
Release type: Local application
System verification: Passed
Persistent storage verification: Passed
Launcher verification: Passed from Terminal



## Animated brand identity

DataPrism AI features the Spectral Expansion animation:

- Rotating crystal with mathematical 3D projection.
- Travelling white light and seven spectral beams.
- Branching data particles and expanding orbital waves.
- Lightweight Canvas rendering without additional dependencies.
- Overview animation controls and reduced-motion support.
- AI activity-responsive animation speed.

The existing virtual environment, local storage directory,
and browser storage keys retain their legacy identifiers
for backward compatibility.
