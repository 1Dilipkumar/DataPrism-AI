# Eclipse AI v1.0

Universal Data Intelligence Assistant

## Overview

Eclipse AI, formerly SalesIQ, is a locally powered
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

## Launch Application

From the project directory:

    ./"Launch Eclipse AI.command"

Application URL:

    http://127.0.0.1:5173

Backend API:

    http://127.0.0.1:8000

API Documentation:

    http://127.0.0.1:8000/docs

## Stop Application

    ./"Stop Eclipse AI.command"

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

