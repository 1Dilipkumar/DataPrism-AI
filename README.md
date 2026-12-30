# DataPrism AI

### See Beyond the Data.

**A local-first, universal AI-powered data intelligence platform.**

![Python](https://img.shields.io/badge/Python-3.12-blue)
![React](https://img.shields.io/badge/React-19-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-6-blue)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688)
![Ollama](https://img.shields.io/badge/AI-Ollama-black)
![Tests](https://img.shields.io/badge/Regression_Tests-99%2F99-brightgreen)
![Status](https://img.shields.io/badge/Deployment-Local-purple)

## Overview

DataPrism AI transforms structured datasets into actionable
analytical insights through natural-language conversations,
interactive dashboards, SQL, statistical analysis and machine learning.

It combines deterministic analytical intelligence with locally hosted
large language models, enabling users to explore data without
requiring paid AI API services.

Originally developed as SalesIQ and subsequently evolved through
Eclipse AI, DataPrism AI extends the original sales-focused concept
into a multi-domain data intelligence platform.

## Application Workspaces

| Workspace | Capabilities |
| --- | --- |
| Overview | System health, application information and animated intelligence core |
| AI Chat | Natural-language analysis, contextual follow-ups and verified SQL results |
| Data Hub | CSV and Excel uploads, dataset library and original/cleaned previews |
| Data Quality | Missing values, duplicates, cleaning audit and recommendations |
| Analytics | Adaptive dashboards, KPIs, interactive charts and filters |
| SQL Studio | SQLite query editor, validation, results and visualization |
| Predictive | Forecasting, anomaly detection, correlation and supervised learning |
| Reports | Analytical report previews and PDF, Excel and JSON exports |
| Settings | AI configuration information, storage, privacy and diagnostics |

## Core Capabilities

- Automatic dataset profiling and domain identification.
- Conservative data cleaning with original data preservation.
- Domain-adaptive analytical dashboards.
- Hybrid deterministic and LLM-assisted query planning.
- Context-aware analytical conversations.
- Read-only SQL validation and execution.
- Automatic SQL repair for rejected analytical queries.
- Statistical analysis, temporal comparisons and verified rankings.
- Predictive analytics and machine learning.
- Persistent datasets and conversation history.
- Adaptive model memory management.
- Reusable, memory-aware SQL database caching.
- One-command application startup and shutdown.

## Supported Domains

| Domain | Example analytical applications |
| --- | --- |
| Sales | Orders, transactions, quantities and product performance |
| Human Resources | Salary, employee distribution, tenure and attrition |
| Finance | Expenses, transactions and account analysis |
| Education | Student performance, subjects and scores |
| Healthcare | Patient records and treatment costs |
| Marketing | Campaigns, impressions, clicks and conversions |
| Supply Chain | Suppliers, warehouses and operational metrics |
| General Analytics | Custom structured datasets |

Domain detection is heuristic and includes confidence indicators.
Unfamiliar schemas and ambiguous business definitions may require
clarification.

## System Architecture

```mermaid
flowchart TD
    U[User] --> UI[React and TypeScript Interface]
    UI --> API[FastAPI Backend]

    API --> D[Dataset Intelligence]
    D --> C[Cleaning and Profiling]
    C --> S[Persistent Local Storage]

    API --> A[Conversational Intelligence]
    A --> P[Deterministic Analytical Planner]
    A --> L[Local LLM Provider]

    L --> Q[Qwen 3.5 4B]
    L --> F[Qwen 2.5 3B Fallback]

    P --> V[Analytical and SQL Validation]
    L --> V
    V --> SQL[Read-only SQLite Engine]
    S --> SQL
    SQL --> R[Verified Query Results]
    R --> UI

    API --> ML[Predictive Analytics]
    API --> REP[Reporting Engine]
    ML --> UI
    REP --> UI
```

## Hybrid AI Intelligence

DataPrism AI prioritizes deterministic analytical planning
for supported calculations before invoking a language model.

| Engine | Responsibility |
| --- | --- |
| Deterministic intelligence | Supported aggregations, filtering, statistics and temporal analysis |
| Qwen3.5 4B | Advanced natural-language SQL generation |
| Qwen2.5 3B | Default general model and automatic provider fallback |
| SQLGlot | SQL parsing and structural validation |
| SQLite | Execution against the selected dataset |

The application validates recognized analytical requirements
before executing generated SQL.

Invalid queries can be repaired through bounded retry attempts.
Results are calculated using the dataset rather than relying
on language-model arithmetic.

Model attribution identifies whether a response was generated
through deterministic intelligence or an actual local AI model.

## Advanced Analytics

Supported analytical operations include:

- Record and distinct-entity counts.
- Filtered sums, averages, minimums and maximums.
- Grouped aggregations and categorical comparisons.
- Contribution percentages.
- Top and bottom rankings with tie handling.
- Daily, monthly, quarterly and yearly aggregations.
- Period-over-period comparisons and percentage growth.
- Median, population and sample variance.
- Population and sample standard deviation.
- Verified descriptive insights for supported grouped results.

Predictive functionality includes time-series forecasting,
anomaly detection, correlation analysis, regression and classification.

Predictive results require suitable data, appropriate assumptions
and independent interpretation.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Visualization | Plotly, Canvas 2D, Motion |
| SQL Editor | CodeMirror |
| Backend | Python, FastAPI, Uvicorn |
| Data Processing | Pandas, NumPy |
| SQL Intelligence | SQLite, SQLGlot |
| Local AI | Ollama, Qwen3.5, Qwen2.5 |
| Machine Learning | Scikit-learn, SciPy, Statsmodels |
| Storage | Parquet, typed JSON, SQLite |
| Reporting | ReportLab, OpenPyXL |
| Monitoring | psutil |
| Testing | Python unittest, FastAPI TestClient |

## Spectral Expansion

The animated DataPrism identity represents the transformation
of raw data into multiple dimensions of analytical intelligence.

The animation features mathematical 3D projection rendered
using lightweight Canvas 2D, a rotating prism, spectral beams,
branching particles and expanding orbital waves.

It supports visibility-aware rendering, reduced-motion preferences
and AI activity-responsive animation speeds.

## Performance Benchmarks

Measured during development on an Apple Silicon MacBook
with 8 GB of RAM.

| Benchmark | Original | Optimized |
| --- | ---: | ---: |
| SQL analysis, 100,000 records | 108.8 ms | 24.1 ms |
| SQL analysis, 250,000 records | 170 ms | 71.2 ms |
| Repeated live analytical query | 127.7 ms | 19.8 ms |
| LLM input payload | 9,180 bytes | 4,615 bytes |
| Average LLM prompt tokens | 1,351 | 754.7 |
| Average prompt processing | 8.909 s | 4.811 s |
| Average LLM response | 12.717 s | 11.515 s |
| Main JavaScript bundle | 1,013.65 kB | 409.33 kB |
| Plotly JavaScript bundle | 4,670.72 kB | 1,172.58 kB |

Additional measured results:

- 100,000-record upload and processing: 4.31 seconds.
- Average deterministic live analytical response: 44.3 ms.
- Available RAM recovered after model unloading: 1.69 GiB.
- Spectral Expansion animation bundle: 4.41 kB.
- Removed 51 unused dependency packages.

These are development benchmarks from specific workloads,
not guaranteed performance on every dataset or machine.
Cold-start latency, memory pressure and query complexity
can significantly affect response times.

## Installation

### Prerequisites

- Python 3.12
- Node.js 24 and npm
- Git
- Ollama
- Sufficient RAM and disk space for the selected local models

The application has been developed and tested primarily
on Apple Silicon macOS with 8 GB RAM.

### 1. Clone the repository

```bash
git clone https://github.com/1Dilipkumar/DataPrism-AI.git
cd DataPrism-AI
```

### 2. Configure the backend

```bash
python3.12 -m venv .venv-eclipse
source .venv-eclipse/bin/activate
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
```

### 3. Install frontend dependencies

```bash
cd frontend
npm ci
cd ..
```

### 4. Configure local AI

Install Ollama from https://ollama.com and ensure its service
is running.

```bash
ollama pull qwen2.5:3b
ollama pull qwen3.5:4b
```

No paid AI API key is required.

## Running the Application

From the project directory on macOS:

```bash
bash "Launch DataPrism AI.command"
```

| Service | Address |
| --- | --- |
| Application | http://127.0.0.1:5173 |
| Backend | http://127.0.0.1:8000 |
| Interactive API documentation | http://127.0.0.1:8000/docs |
| Local AI service | http://127.0.0.1:11434 |

### Manual startup

Backend terminal:

```bash
source .venv-eclipse/bin/activate
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Frontend terminal:

```bash
cd frontend
npm run dev
```

### Stop the application

```bash
bash "Stop DataPrism AI.command"
```

Saved datasets and conversations are preserved.
Ollama remains available for other local applications.

## Storage and Memory Management

Default macOS storage directory:

```text
~/Library/Application Support/Eclipse AI
```

Legacy storage identifiers are intentionally retained to preserve
compatibility with earlier local installations.

The application supports:

- Original uploaded file preservation.
- Raw and cleaned dataset persistence.
- Parquet storage with typed JSON fallback.
- Persistent SQLite conversation history.
- Automatic dataset and conversation restoration.
- Bounded in-memory dataset and SQL caches.
- Cache invalidation when dataset content changes.
- Model unloading when available memory falls below the
  configured internal threshold.

Clearing memory caches does not delete saved datasets.

## Application Limits

| Resource | Limit |
| --- | ---: |
| Uploaded file size | 25 MB |
| Dataset rows | 250,000 |
| Dataset columns | 200 |
| Dataset cells | 5,000,000 |
| Stored datasets | 50 |
| Dataset storage capacity | 2 GiB |
| Saved conversations | 200 |
| Messages per conversation | 500 |
| SQL result rows | 500 |
| Retained SQL database size | 32 MiB |
| Reusable SQL cache dataset cells | 2,000,000 |
| LLM context window | 4,096 tokens |

The row, column and cell limits apply together.
The reusable SQL cache limit is separate from the dataset
processing limit.

## Automated Testing

The permanent regression suite contains 99 tests across
five test modules.

| Test suite | Latest recorded result |
| --- | ---: |
| Analytical regression | 45/45 |
| Conditional percentage intelligence | 9/9 |
| Dataset robustness | 15/15 |
| Security and concurrency | 16/16 |
| Storage reliability | 3/3 |
| AI provider reliability | 11/11 |
| Total | 99/99 |

Additional development validation:

- Live AI reliability: 5/5.
- Final API and service checks: 12/12.
- Synthetic domain identification: 8/8.
- Phase 5 performance validation: 126/126 checks.
- Actual Ollama model unloading: verified.
- Frontend production build: successful.

Run the permanent test suite from the repository root:

```bash
python -m unittest discover -s tests -v
```

Validate backend compilation:

```bash
python -m compileall -q backend
```

Build frontend production assets:

```bash
cd frontend
npm run build
```

Automated tests use synthetic data, simulated provider failures
and isolated temporary storage where appropriate.

## Security and Privacy

DataPrism AI is currently intended for local, single-user operation.

Existing protections include:

- Loopback-bound application services.
- Trusted host and browser origin validation.
- Read-only SQL execution.
- SQL parsing and restricted table access.
- SQL result and execution resource limits.
- Analytical validation for recognized query requirements.
- Dataset and conversation identifier validation.
- Original dataset preservation.
- Local model inference without a required external AI API.

Application-level encryption, multi-user authentication
and public deployment isolation are not currently implemented.

Do not expose the development services directly to the internet.

## Project Structure

```text
DataPrism-AI/
├── backend/
│   ├── main.py
│   ├── ai_provider.py
│   ├── conversation_engine.py
│   ├── analytical_planner.py
│   ├── analytical_validator.py
│   ├── semantic_engine.py
│   ├── dataset_engine.py
│   ├── dataset_manager.py
│   ├── cleaning_engine.py
│   ├── analytics_engine.py
│   ├── analytics_intelligence.py
│   ├── sql_engine.py
│   ├── predictive_engine.py
│   ├── report_engine.py
│   ├── storage_engine.py
│   ├── conversation_storage.py
│   ├── system_engine.py
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── App.tsx
│   │   ├── api.ts
│   │   └── chartEngine.ts
│   ├── package.json
│   └── vite.config.ts
├── tests/
├── Launch DataPrism AI.command
├── Stop DataPrism AI.command
└── README.md
```

## Known Limitations

- AI-generated SQL can still contain semantic errors.
- Analytical results should be independently verified.
- Some complex business calculations require clarification.
- Wide schemas may exceed the model context window.
- Specialized data types may require preprocessing.
- Large visualization modules remain loaded on demand.
- Advanced models can create significant memory pressure.
- Browser and platform compatibility testing is incomplete.
- The current launcher uses a frontend development server.
- Standalone desktop packaging is not yet implemented.
- Public multi-user deployment requires additional security work.

## Release Status

Current focus: preparation of the advanced local application release.

The application has passed its recorded automated regression,
performance and service validation checks. These results do not
constitute a guarantee of universal correctness or production
security certification.

## Developer

**Dilip Kumar Erelli**

Project Developer

GitHub: https://github.com/1Dilipkumar

---

**DataPrism AI — See Beyond the Data.**

## v2.0.1 Improvements

- Adaptive Intelligence chat interface.
- Actual response-level AI engine and model attribution.
- Deterministic conditional percentage calculations.
- Unknown categorical value clarification.
- Nine additional permanent regression tests.
- 99/99 local regression tests passed.
- Three live percentage intelligence checks passed.


## v2.0.2 Improvements

- Adaptive AI System Monitor with model availability.
- Separate pie and donut visualizations.
- Conservative chart eligibility validation.
- Deterministic grouped record counts.
- Verified conversational data quality assessments.
- Natural-language highest and lowest rankings.
- Correct analytical metric selection for ranking charts.
- Percentage KPI formatting.
- Improved graceful shutdown and restart reliability.
- Automated frontend chart and formatting tests in CI.

### Latest Validation

| Test suite | Passed |
|---|---:|
| Backend regression | 112/112 |
| Frontend regression | 20/20 |
| Combined automated tests | 132/132 |

Local production build and targeted browser verification passed.
