
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'

import CodeMirror from '@uiw/react-codemirror'
import { sql, SQLite } from '@codemirror/lang-sql'
import { EditorView, keymap } from '@codemirror/view'

import {
  AlertCircle,
  Braces,
  CheckCircle2,
  Clock3,
  Code2,
  Copy,
  Database,
  FileCode2,
  History,
  LoaderCircle,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Table2,
  Terminal,
  Trash2,
} from 'lucide-react'

import {
  getSchema,
  getErrorMessage,
  type Dataset,
  type QueryResult,
} from '../api'

const QueryResults = lazy(() => import('./QueryResults'))
const QueryChart = lazy(() => import('./QueryChart'))

interface SQLStudioProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
}

interface SchemaColumn {
  column_name: string
  display_name?: string
  original_dtype?: string
  structural_type?: string
  analytical_role?: string
  missing_count?: number
  unique_count?: number
}

interface QueryHistoryItem {
  id: string
  sql: string
  status: 'success' | 'error'
  timestamp: string
  executionTime?: number
  rows?: number
}

interface QueryTemplate {
  label: string
  description: string
  sql: string
}

const DEFAULT_QUERY = `SELECT *
FROM dataset
LIMIT 20;`

function quoteIdentifier(value: string) {
  return `"${value.replace(/"/g, '""')}"`
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 4,
  }).format(value)
}

function friendlyName(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const editorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#0d0e15',
      color: '#e2e8f0',
      fontSize: '14px',
    },

    '.cm-content': {
      fontFamily:
        'SFMono-Regular, Consolas, Liberation Mono, monospace',
      padding: '18px 0',
      caretColor: '#a78bfa',
      lineHeight: '1.9',
    },

    '.cm-gutters': {
      backgroundColor: '#101119',
      color: '#64748b',
      border: 'none',
    },

    '.cm-activeLine': {
      backgroundColor: '#8b5cf60c',
    },

    '.cm-activeLineGutter': {
      backgroundColor: '#8b5cf615',
      color: '#a78bfa',
    },

    '.cm-focused': {
      outline: 'none',
    },

    '.cm-selectionBackground': {
      backgroundColor: '#8b5cf635 !important',
    },

    '.cm-tooltip': {
      backgroundColor: '#1b1c26',
      border: '1px solid #35364a',
      borderRadius: '8px',
      color: '#e2e8f0',
    },

    '.cm-tooltip-autocomplete ul li[aria-selected]': {
      backgroundColor: '#8b5cf635',
      color: '#ffffff',
    },
  },
  { dark: true }
)

function createTemplates(
  columns: SchemaColumn[]
): QueryTemplate[] {
  const templates: QueryTemplate[] = [
    {
      label: 'Preview records',
      description: 'Inspect the first 20 records',
      sql: DEFAULT_QUERY,
    },
    {
      label: 'Count records',
      description: 'Calculate total dataset records',
      sql: `SELECT COUNT(*) AS total_records
FROM dataset;`,
    },
  ]

  const dimension = columns.find(
    (column) =>
      column.analytical_role === 'dimension' &&
      (column.unique_count || 0) >= 2 &&
      (column.unique_count || 0) <= 50
  )

  const measure = columns.find(
    (column) =>
      column.analytical_role === 'measure_candidate' &&
      /int|float|double|decimal|numeric/i.test(
        column.original_dtype || ''
      )
  )

  if (dimension) {
    const name = quoteIdentifier(dimension.column_name)

    templates.push({
      label: 'Category distribution',
      description: `Count records by ${friendlyName(
        dimension.column_name
      )}`,
      sql: `SELECT
    ${name},
    COUNT(*) AS record_count
FROM dataset
GROUP BY ${name}
ORDER BY record_count DESC
LIMIT 20;`,
    })
  }

  if (measure) {
    const name = quoteIdentifier(measure.column_name)

    templates.push({
      label: 'Descriptive statistics',
      description: `Summarize ${friendlyName(
        measure.column_name
      )}`,
      sql: `SELECT
    COUNT(${name}) AS valid_records,
    MIN(${name}) AS minimum_value,
    MAX(${name}) AS maximum_value,
    AVG(${name}) AS average_value
FROM dataset;`,
    })

    if (dimension) {
      const group = quoteIdentifier(
        dimension.column_name
      )

      templates.push({
        label: 'Grouped comparison',
        description: 'Compare averages across groups',
        sql: `SELECT
    ${group},
    AVG(${name}) AS average_value,
    COUNT(*) AS record_count
FROM dataset
GROUP BY ${group}
ORDER BY average_value DESC
LIMIT 20;`,
      })
    }
  }

  return templates
}

export default function SQLStudio({
  activeDataset,
  onOpenDataHub,
}: SQLStudioProps) {
  const datasetId = activeDataset?.dataset_id

  const [query, setQuery] = useState(DEFAULT_QUERY)

  const [columns, setColumns] = useState<
    SchemaColumn[]
  >([])

  const [result, setResult] =
    useState<QueryResult | null>(null)

  const [history, setHistory] = useState<
    QueryHistoryItem[]
  >([])

  const [schemaLoading, setSchemaLoading] =
    useState(false)

  const [schemaError, setSchemaError] =
    useState('')

  const [schemaSearch, setSchemaSearch] =
    useState('')

  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  const [activeTab, setActiveTab] = useState<
    'results' | 'history'
  >('results')

  const [schemaRefresh, setSchemaRefresh] =
    useState(0)

  const requestRef =
    useRef<AbortController | null>(null)

  const runRef = useRef<() => void>(() => {})

  const runningRef = useRef(false)

  useEffect(() => {
    requestRef.current?.abort()
    requestRef.current = null
    runningRef.current = false

    setQuery(DEFAULT_QUERY)
    setResult(null)
    setError('')
    setHistory([])
    setRunning(false)
    setSchemaSearch('')
    setActiveTab('results')

    return () => {
      requestRef.current?.abort()
    }
  }, [datasetId])

  useEffect(() => {
    let cancelled = false

    setColumns([])
    setSchemaError('')

    if (!datasetId) {
      setSchemaLoading(false)
      return
    }

    setSchemaLoading(true)

    getSchema(datasetId)
      .then((response) => {
        if (cancelled) return

        const context = response as unknown as {
          schema?: SchemaColumn[]
        }

        if (!Array.isArray(context.schema)) {
          throw new Error('Invalid dataset schema.')
        }

        setColumns(context.schema)
      })
      .catch((requestError) => {
        if (!cancelled) {
          setSchemaError(
            getErrorMessage(requestError)
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSchemaLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [datasetId, schemaRefresh])

  const extensions = useMemo(
    () => [
      sql({
        dialect: SQLite,
        schema: {
          dataset: columns.map(
            (column) => column.column_name
          ),
        },
        defaultTable: 'dataset',
      }),

      editorTheme,

      EditorView.lineWrapping,

      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            runRef.current()
            return true
          },
        },
      ]),
    ],
    [columns]
  )

  const templates = useMemo(
    () => createTemplates(columns),
    [columns]
  )

  const visibleColumns = columns.filter(
    (column) =>
      column.column_name
        .toLowerCase()
        .includes(schemaSearch.toLowerCase())
  )

  function addHistory(
    item: Omit<QueryHistoryItem, 'id' | 'timestamp'>
  ) {
    setHistory((previous) => [
      {
        ...item,
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
      },
      ...previous,
    ].slice(0, 30))
  }

  async function executeQuery() {
    if (!datasetId || runningRef.current) return

    const submittedQuery = query.trim()

    if (!submittedQuery) {
      setError('Enter a SQL query first.')
      return
    }

    if (submittedQuery.length > 15000) {
      setError('SQL queries cannot exceed 15,000 characters.')
      return
    }

    const controller = new AbortController()

    requestRef.current = controller
    runningRef.current = true

    setRunning(true)
    setError('')
    setResult(null)
    setActiveTab('results')

    try {
      const response = await fetch(
        `/api/datasets/${encodeURIComponent(datasetId)}/sql`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json',
          },

          body: JSON.stringify({
            sql: submittedQuery,
          }),

          signal: controller.signal,
        }
      )

      const data = await response.json()

      if (!response.ok) {
        const detail = data.detail

        throw new Error(
          typeof detail === 'string'
            ? detail
            : detail?.message ||
              'SQL query could not be executed.'
        )
      }

      if (
        !Array.isArray(data.columns) ||
        !Array.isArray(data.rows)
      ) {
        throw new Error('Invalid SQL result.')
      }

      if (controller.signal.aborted) return

      const verifiedResult = data as QueryResult

      setResult(verifiedResult)

      addHistory({
        sql: submittedQuery,
        status: 'success',
        executionTime:
          verifiedResult.execution_time_ms,
        rows: verifiedResult.returned_rows,
      })
    } catch (requestError) {
      if (controller.signal.aborted) return

      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to execute query.'
      )

      addHistory({
        sql: submittedQuery,
        status: 'error',
      })
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null
        runningRef.current = false
        setRunning(false)
      }
    }
  }

  useEffect(() => {
    runRef.current = () => {
      void executeQuery()
    }
  })

  function loadQuery(value: string) {
    if (running) return

    setQuery(value)
    setResult(null)
    setError('')
    setActiveTab('results')
  }

  async function copyQuery() {
    try {
      await navigator.clipboard.writeText(query)

      setCopied(true)

      window.setTimeout(
        () => setCopied(false),
        1500
      )
    } catch {
      setError('Unable to access the clipboard.')
    }
  }

  if (!activeDataset) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-violet-500/10 text-violet-400">
            <Database size={36} />
          </div>

          <h1 className="text-2xl font-semibold text-white">
            SQL Studio
          </h1>

          <p className="mt-3 text-sm leading-7 text-slate-400">
            Upload a dataset to explore its schema,
            execute SQL queries and visualize results.
          </p>

          <button
            onClick={onOpenDataHub}
            className="mt-6 rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium text-white hover:bg-violet-500"
          >
            Open Data Hub
          </button>
        </div>
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-[1920px] space-y-6 p-4 md:p-6">

      {/* WORKSPACE HEADER */}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-violet-400">
            <Terminal size={14} />
            Advanced analytics
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-white">
            SQL Studio
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Explore your data with secure, read-only SQL.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-400">
            <ShieldCheck size={15} />
            Read-only
          </span>

          <span className="rounded-lg border border-white/10 bg-[#13141c] px-3 py-2 text-xs text-slate-300">
            SQLite Engine
          </span>
        </div>
      </header>

      {/* DATASET SUMMARY */}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Active dataset',
            value: activeDataset.filename,
            icon: Database,
          },
          {
            label: 'Total records',
            value: formatNumber(activeDataset.rows),
            icon: Table2,
          },
          {
            label: 'Available columns',
            value: formatNumber(activeDataset.columns),
            icon: Braces,
          },
          {
            label: 'Result limit',
            value: '500 rows',
            icon: ShieldCheck,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="min-w-0 rounded-xl border border-white/10 bg-[#13141c] p-4"
          >
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <item.icon
                size={15}
                className="text-violet-400"
              />
              {item.label}
            </div>

            <div className="mt-3 break-all text-lg font-semibold text-white">
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* MAIN SQL WORKSPACE */}

      <div className="grid min-w-0 gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">

        {/* SCHEMA EXPLORER */}

        <aside className="min-w-0 rounded-2xl border border-white/10 bg-[#13141c]">

          <div className="border-b border-white/5 p-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Database
                  size={17}
                  className="text-violet-400"
                />
                Schema Explorer
              </h2>

              <button
                title="Refresh schema"
                onClick={() =>
                  setSchemaRefresh((value) => value + 1)
                }
                className="text-slate-400 hover:text-white"
              >
                <RotateCcw size={15} />
              </button>
            </div>

            <div className="mt-4 rounded-lg bg-violet-500/10 p-3">
              <div className="flex items-center gap-2 text-sm text-violet-300">
                <Table2 size={16} />
                dataset
              </div>

              <p className="mt-1 text-xs text-slate-400">
                {activeDataset.columns} columns
              </p>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
              <Search
                size={14}
                className="text-slate-500"
              />

              <input
                value={schemaSearch}
                onChange={(event) =>
                  setSchemaSearch(event.target.value)
                }
                placeholder="Search columns..."
                className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none"
              />
            </div>
          </div>

          <div className="max-h-[550px] space-y-1 overflow-y-auto p-3">

            {schemaLoading && (
              <div className="flex items-center gap-2 p-3 text-xs text-slate-400">
                <LoaderCircle
                  size={16}
                  className="animate-spin"
                />
                Loading schema...
              </div>
            )}

            {schemaError && (
              <p className="p-3 text-xs leading-6 text-red-300">
                {schemaError}
              </p>
            )}

            {visibleColumns.map((column) => (
              <button
                key={column.column_name}
                disabled={running}
                title="Append quoted column to editor"
                onClick={() =>
                  setQuery((previous) =>
                    previous +
                    ' ' +
                    quoteIdentifier(column.column_name)
                  )
                }
                className="w-full rounded-lg p-3 text-left hover:bg-white/5 disabled:opacity-50"
              >
                <div className="flex items-center gap-2">
                  <Braces
                    size={13}
                    className="shrink-0 text-violet-400"
                  />

                  <span className="break-all text-xs font-medium text-slate-200">
                    {column.column_name}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded bg-white/5 px-2 py-1 text-[10px] text-slate-400">
                    {column.original_dtype ||
                      column.structural_type ||
                      'unknown'}
                  </span>

                  {column.analytical_role && (
                    <span className="text-[10px] text-slate-500">
                      {friendlyName(
                        column.analytical_role
                      )}
                    </span>
                  )}
                </div>
              </button>
            ))}

            {!schemaLoading &&
              !schemaError &&
              visibleColumns.length === 0 && (
                <p className="p-3 text-xs text-slate-500">
                  No matching columns.
                </p>
              )}
          </div>

          <div className="border-t border-white/5 p-4 text-xs leading-6 text-slate-500">
            Click a column to append its quoted name
            to the SQL editor.
          </div>
        </aside>

        {/* EDITOR AND RESULTS */}

        <div className="min-w-0 space-y-5">

          <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#13141c]">

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Code2
                  size={18}
                  className="text-violet-400"
                />
                Query Editor
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  title="Copy SQL"
                  onClick={copyQuery}
                  className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
                >
                  {copied
                    ? <CheckCircle2 size={14} />
                    : <Copy size={14} />}

                  {copied ? 'Copied' : 'Copy'}
                </button>

                <button
                  disabled={running}
                  onClick={() =>
                    loadQuery(DEFAULT_QUERY)
                  }
                  className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5 disabled:opacity-40"
                >
                  Reset
                </button>

                <button
                  disabled={running || !query.trim()}
                  onClick={() => void executeQuery()}
                  className="flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                >
                  {running
                    ? <LoaderCircle
                        size={15}
                        className="animate-spin"
                      />
                    : <Play size={15} />}

                  {running
                    ? 'Executing...'
                    : 'Run SQL'}
                </button>
              </div>
            </div>

            <CodeMirror
              value={query}
              height="330px"
              theme="dark"
              extensions={extensions}
              editable={!running}
              onChange={setQuery}
              basicSetup={{
                lineNumbers: true,
                foldGutter: true,
                highlightActiveLine: true,
                bracketMatching: true,
                autocompletion: true,
                closeBrackets: true,
                highlightSelectionMatches: true,
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 px-4 py-3 text-[11px] text-slate-500">
              <span>
                SQLite dialect · Command/Ctrl + Enter to run
              </span>

              <span>
                {formatNumber(query.length)} characters
              </span>
            </div>
          </section>

          {/* QUERY TEMPLATES */}

          <section className="rounded-2xl border border-white/10 bg-[#13141c] p-4">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">
              <FileCode2
                size={17}
                className="text-violet-400"
              />
              Suggested Queries
            </h2>

            <div className="grid gap-3 sm:grid-cols-2">
              {templates.map((template) => (
                <button
                  key={template.label}
                  disabled={running}
                  onClick={() =>
                    loadQuery(template.sql)
                  }
                  className="rounded-xl border border-white/10 bg-black/10 p-3 text-left transition-colors hover:border-violet-500/40 hover:bg-violet-500/5 disabled:opacity-40"
                >
                  <p className="text-xs font-medium text-violet-300">
                    {template.label}
                  </p>

                  <p className="mt-2 text-xs leading-5 text-slate-400">
                    {template.description}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* RESULTS AND HISTORY TABS */}

          <section className="min-w-0 rounded-2xl border border-white/10 bg-[#13141c]">

            <div className="flex items-center gap-5 border-b border-white/5 px-5">
              {[
                {
                  id: 'results' as const,
                  label: 'Query Results',
                  icon: Table2,
                },
                {
                  id: 'history' as const,
                  label: 'Query History',
                  icon: History,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 border-b-2 py-4 text-sm ${
                    activeTab === tab.id
                      ? 'border-violet-500 text-violet-300'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <tab.icon size={16} />

                  {tab.label}

                  {tab.id === 'history' && (
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-xs">
                      {history.length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="min-w-0 space-y-4 p-4">

              {activeTab === 'results' ? (
                <>
                  {running && (
                    <div className="flex min-h-40 flex-col items-center justify-center gap-3">
                      <LoaderCircle
                        size={30}
                        className="animate-spin text-violet-400"
                      />

                      <p className="text-sm text-slate-400">
                        Executing SQL query...
                      </p>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
                      <div className="flex items-center gap-2 text-sm font-medium text-red-300">
                        <AlertCircle size={18} />
                        Query failed
                      </div>

                      <p className="mt-3 break-words text-xs leading-6 text-red-200">
                        {error}
                      </p>
                    </div>
                  )}

                  {result && !running && (
                    <>
                      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs">
                        <span className="flex items-center gap-2 text-emerald-400">
                          <CheckCircle2 size={16} />
                          Query successful
                        </span>

                        <span className="text-slate-300">
                          {formatNumber(
                            result.returned_rows
                          )} rows returned
                        </span>

                        <span className="flex items-center gap-2 text-slate-400">
                          <Clock3 size={14} />

                          {formatNumber(
                            result.execution_time_ms
                          )} ms
                        </span>
                      </div>

                      {result.truncated && (
                        <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-6 text-amber-300">
                          Results are limited to 500 rows.
                          Use aggregation or a narrower
                          WHERE condition for further analysis.
                        </p>
                      )}

                      <Suspense
                        fallback={
                          <div className="p-6 text-sm text-slate-400">
                            Loading results...
                          </div>
                        }
                      >
                        <QueryResults result={result} />

                        <QueryChart result={result} />
                      </Suspense>
                    </>
                  )}

                  {!result && !running && !error && (
                    <div className="flex min-h-44 flex-col items-center justify-center gap-3 text-center">
                      <Terminal
                        size={30}
                        className="text-slate-600"
                      />

                      <p className="text-sm text-slate-400">
                        Run a query to view your results.
                      </p>

                      <p className="text-xs text-slate-500">
                        Tables, charts and CSV export
                        appear automatically.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-slate-400">
                      Last 30 queries in this workspace session
                    </p>

                    <button
                      onClick={() => setHistory([])}
                      disabled={!history.length || running}
                      className="flex items-center gap-2 text-xs text-slate-400 hover:text-red-400 disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                      Clear
                    </button>
                  </div>

                  {!history.length && (
                    <p className="py-10 text-center text-sm text-slate-500">
                      No queries executed yet.
                    </p>
                  )}

                  {history.map((item) => (
                    <button
                      key={item.id}
                      disabled={running}
                      onClick={() => loadQuery(item.sql)}
                      className="w-full rounded-xl border border-white/10 bg-black/10 p-4 text-left hover:border-violet-500/30 disabled:opacity-40"
                    >
                      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
                        <span
                          className={
                            item.status === 'success'
                              ? 'text-emerald-400'
                              : 'text-red-400'
                          }
                        >
                          {item.status === 'success'
                            ? 'Successful'
                            : 'Failed'}
                        </span>

                        <span className="text-slate-500">
                          {new Date(
                            item.timestamp
                          ).toLocaleTimeString()}
                        </span>

                        {item.executionTime !== undefined && (
                          <span className="text-slate-400">
                            {formatNumber(
                              item.executionTime
                            )} ms
                          </span>
                        )}

                        {item.rows !== undefined && (
                          <span className="text-slate-400">
                            {item.rows} rows
                          </span>
                        )}
                      </div>

                      <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-6 text-slate-300">
                        {item.sql}
                      </pre>
                    </button>
                  ))}
                </>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* SECURITY FOOTER */}

      <footer className="flex items-start gap-3 rounded-xl border border-emerald-500/10 bg-emerald-500/5 p-4">
        <ShieldCheck
          size={19}
          className="mt-0.5 shrink-0 text-emerald-400"
        />

        <div>
          <p className="text-xs font-medium text-emerald-300">
            Protected analytical environment
          </p>

          <p className="mt-2 text-xs leading-6 text-slate-400">
            Queries execute against the complete cleaned
            dataset. Data modification and external
            database access are blocked. Analytics
            dashboard filters do not affect SQL Studio.
            Query history is temporary.
          </p>
        </div>
      </footer>
    </section>
  )
}
