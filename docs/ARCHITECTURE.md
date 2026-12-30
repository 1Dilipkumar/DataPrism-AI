# DataPrism AI — Technical Architecture

## 1. Design Principles

DataPrism AI follows a local-first, modular architecture
with the following objectives:

- Dataset-independent analytical processing.
- Deterministic calculations wherever possible.
- Local language-model inference.
- Read-only analytical SQL execution.
- Original data preservation.
- Persistent local storage.
- Resource-conscious operation.
- Separation of frontend and backend responsibilities.

## 2. Architecture Layers

| Layer | Responsibility |
| --- | --- |
| Presentation | React interface, workspaces and visualizations |
| API | FastAPI request handling and validation |
| Data intelligence | Dataset profiling and semantic recognition |
| Analytical intelligence | Query planning and statistical calculations |
| AI provider | Local model inference and automatic fallback |
| Execution | Restricted SQLite analytical queries |
| Persistence | Dataset files and conversation storage |
| Monitoring | System health and resource diagnostics |

## 3. Dataset Processing Pipeline

```mermaid
flowchart LR
    A[CSV or Excel] --> B[Upload Validation]
    B --> C[Raw Dataset]
    C --> D[Conservative Cleaning]
    D --> E[Schema Profiling]
    E --> F[Domain Detection]
    F --> G[Dashboard Generation]
    D --> H[Persistent Storage]
    H --> I[SQL and Predictive Analysis]
```

The original dataset is preserved.

Cleaning operations are conservative, with recommendations
for transformations that require human confirmation.

Dataset profiling identifies structural types, analytical
roles, missing values and potential semantic ambiguities.

## 4. Conversational Intelligence Pipeline

```mermaid
flowchart TD
    A[User Question] --> B[Intent Detection]
    B --> C[Dataset and Conversation Context]
    C --> D{Deterministic Plan Available?}
    D -->|Yes| E[Deterministic SQL]
    D -->|No| F[Qwen3.5 Advanced Model]
    F -->|Provider Failure| G[Qwen2.5 Fallback]
    E --> H[Analytical Validation]
    F --> H
    G --> H
    H --> I[SQL Security Validation]
    I --> J[SQLite Execution]
    H -->|Rejected| K[Bounded Repair]
    I -->|Rejected| K
    J -->|Execution Failure| K
    K --> F
    J -->|Success| L[Result Formatting]
    L --> M[User Response]
```

Deterministic planning handles supported analytical patterns
without requiring language-model inference.

The LLM generates analytical query plans rather than being
trusted to perform numerical calculations independently.

SQL is validated before execution. Semantic validation
reduces identifiable analytical errors but does not prove
that every generated query matches the user's intent.

## 5. Backend Module Responsibilities

| Module | Responsibility |
| --- | --- |
| main.py | API routes and request orchestration |
| dataset_manager.py | Upload processing and dataset lifecycle |
| dataset_engine.py | Profiling and domain recognition |
| cleaning_engine.py | Cleaning operations and quality reports |
| analytics_engine.py | Dashboard construction |
| analytics_intelligence.py | Enhanced analytical insights |
| conversation_engine.py | Intent routing and conversational orchestration |
| semantic_engine.py | Semantic planning and verified result formatting |
| analytical_planner.py | Deterministic analytical query generation |
| analytical_validator.py | Analytical completeness and scope validation |
| ai_provider.py | Ollama integration, fallback and model memory policy |
| sql_engine.py | SQL validation, execution and reusable database caching |
| predictive_engine.py | Statistical and machine-learning workflows |
| report_engine.py | PDF, Excel and JSON reporting |
| storage_engine.py | Persistent dataset storage |
| conversation_storage.py | SQLite-backed conversation persistence |
| system_engine.py | Environment and resource diagnostics |

## 6. Hybrid Model Strategy

- Default model: Qwen2.5 3B.
- Advanced SQL-planning model: Qwen3.5 4B.
- Provider fallback: Qwen2.5 3B.
- Configured context window: 4,096 tokens.
- Local provider: Ollama.
- Model generation requests are serialized within the process.
- Model attribution records attempted and successful models.

Models may be unloaded after generation when available RAM
falls below 1 GiB.

This reduces retained memory but may increase subsequent
cold-start latency.

## 7. Storage Architecture

Persistent storage includes:

- Original uploaded files.
- Raw and cleaned dataset representations.
- Dataset metadata and manifests.
- Parquet with typed JSON fallback.
- SQLite conversation history.

The default macOS storage directory retains its legacy name:

    ~/Library/Application Support/Eclipse AI

The ECLIPSE_STORAGE_DIR environment variable can override
the storage location.

Dataset and SQL caches are separate from persistent storage.
Clearing caches does not delete saved datasets.

## 8. SQL Execution and Resource Management

The SQL engine implements:

- SQLGlot-based structural validation.
- Read-only SQLite execution.
- Restricted table and operation access.
- Bounded query execution and result sizes.
- Dataset-content-based cache invalidation.
- A single retained reusable SQL database.
- A 32 MiB retained database page-size limit.
- A two-million-cell reusable caching limit.
- Memory-aware cache bypass.

The cache limits do not represent a strict upper bound
on total process memory.

## 9. Frontend Architecture

The React application separates its nine workspaces
into dedicated components.

Major workspace modules and visualization components
are loaded on demand.

The Spectral Expansion identity uses Canvas 2D with
mathematical 3D projection rather than Three.js.

Animation callbacks are suspended when the canvas is
outside the viewport or the browser tab is hidden.
Reduced-motion preferences are supported.

## 10. Testing Strategy

| Test module | Tests |
| --- | ---: |
| Analytical regression | 45 |
| Conditional percentage intelligence | 9 |
| Dataset robustness | 15 |
| Security and concurrency | 16 |
| Storage reliability | 3 |
| AI reliability | 11 |
| Total | 99 |

Tests use synthetic datasets, isolated temporary storage,
concurrent workers and simulated AI-provider failures.

Separate live tests exercise real Ollama inference,
model unloading and application APIs.

Run the permanent regression suite:

    python -m unittest discover -s tests -v

## 11. Deployment Boundary

The current architecture is intended for a local,
single-user application.

Application services bind to loopback addresses.

Public deployment would require additional infrastructure,
including authentication, authorization, HTTPS, tenant
isolation, resource quotas and operational monitoring.

Application-level encryption, distributed locking and
multi-user isolation are not currently implemented.

## 12. Known Engineering Limitations

- Semantic validation covers recognized analytical patterns.
- Wide schemas can exceed local model context capacity.
- Domain identification relies on schema heuristics.
- Concurrent execution is not distributed across servers.
- Predictive models require suitable datasets and validation.
- Memory cleanup does not eliminate inference-time peaks.
- Complete cross-platform browser testing is outstanding.
- Public production deployment has not been certified.
