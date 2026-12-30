
import { useEffect, useState } from 'react'

import {
  ShieldCheck,
  Database,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Lightbulb,
  History,
  GitCompare,
  LoaderCircle,
  RefreshCw,
  Search,
  CircleAlert,
} from 'lucide-react'

import {
  getDataQuality,
  getSchema,
  getErrorMessage,
} from '../api'

import type { Dataset } from '../api'

// --------------------------------------------------
// TYPE DEFINITIONS
// --------------------------------------------------

interface QualityOverview {
  rows: number
  columns: number
  total_cells: number
  missing_cells: number
  duplicate_rows: number
  completeness_percentage: number
}

interface ColumnQuality {
  column_name: string
  structural_type: string
  analytical_role: string
  missing_count: number
  missing_percentage: number
  unique_count: number
  requires_review: boolean
}

interface Recommendation {
  column?: string | null
  type: string
  count?: number
  message?: string
  requires_approval: boolean
  confidence?: number
  variants?: string[]
  ambiguous_dates?: number
  invalid_iso_dates?: number
  parseable_values?: number
  unparseable_values?: number
  lower_bound?: number
  upper_bound?: number
}

interface AuditEntry {
  column: string | null
  operation: string
  affected_rows: number
  description: string
}

interface QualityReport {
  dataset_name: string
  original_rows: number
  cleaned_rows: number
  original_columns: number
  cleaned_columns: number
  duplicates_detected: number
  duplicates_removed: number
  before: QualityOverview
  after: QualityOverview
  recommendations: Recommendation[]
  recommendations_count: number
  audit_log: AuditEntry[]
  original_data_preserved: boolean
}

interface SchemaResponse {
  schema: ColumnQuality[]
}

interface DataQualityProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
}

// --------------------------------------------------
// DISPLAY HELPERS
// --------------------------------------------------

function formatNumber(value: number) {
  return value.toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })
}

function friendlyLabel(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const recommendationDescriptions: Record<string, string> = {
  missing_values:
    'Review missing values before choosing an imputation or removal strategy.',

  possible_missing_tokens:
    'Some text values may represent missing information.',

  exact_duplicates:
    'Review identical records before approving duplicate removal.',

  empty_rows:
    'Completely empty records require review.',

  empty_column:
    'This column contains no populated values.',

  numeric_conversion:
    'Review units and formatting before converting values to numbers.',

  date_format_review:
    'Confirm the correct date convention before conversion.',

  category_consistency:
    'Review potentially equivalent category labels.',

  potential_outliers:
    'Unusual numerical values were detected. They may be valid observations.',
}

// --------------------------------------------------
// REUSABLE METRIC CARD
// --------------------------------------------------

interface MetricCardProps {
  label: string
  value: string
  description: string
  icon: typeof Database
  color: string
}

function MetricCard({
  label,
  value,
  description,
  icon: Icon,
  color,
}: MetricCardProps) {
  return (
    <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

      <div className="mb-4 flex items-center justify-between">

        <span className="text-sm text-zinc-400">
          {label}
        </span>

        <Icon size={20} className={color} />

      </div>

      <div className={`text-3xl font-semibold ${color}`}>
        {value}
      </div>

      <p className="mt-2 text-xs text-zinc-500">
        {description}
      </p>

    </div>
  )
}

// --------------------------------------------------
// MAIN DATA QUALITY WORKSPACE
// --------------------------------------------------

export default function DataQuality({
  activeDataset,
  onOpenDataHub,
}: DataQualityProps) {

  const [report, setReport] =
    useState<QualityReport | null>(null)

  const [columns, setColumns] =
    useState<ColumnQuality[]>([])

  const [loading, setLoading] = useState(false)

  const [error, setError] = useState('')

  const [search, setSearch] = useState('')

  const [issuesOnly, setIssuesOnly] = useState(false)

  const [refreshKey, setRefreshKey] = useState(0)

  const [loadedDatasetId, setLoadedDatasetId] =
    useState<string | null>(null)

  const datasetId = activeDataset?.dataset_id

  // --------------------------------------------------
  // FETCH QUALITY AND SCHEMA INFORMATION
  // --------------------------------------------------

  useEffect(() => {

    let cancelled = false

    async function loadQuality() {

      setReport(null)
      setColumns([])
      setError('')
      setLoadedDatasetId(null)

      if (!datasetId) {
        setLoading(false)
        return
      }

      setLoading(true)

      try {

        const [qualityData, schemaData] =
          await Promise.all([
            getDataQuality(datasetId),
            getSchema(datasetId),
          ])

        const quality = qualityData as QualityReport

        const schema = schemaData as SchemaResponse

        if (
          !quality.before ||
          !quality.after ||
          !Array.isArray(quality.recommendations) ||
          !Array.isArray(quality.audit_log) ||
          !Array.isArray(schema.schema)
        ) {
          throw new Error(
            'Invalid data quality response from the backend.',
          )
        }

        if (!cancelled) {

          setReport(quality)
          setColumns(schema.schema)
          setLoadedDatasetId(datasetId)

        }

      } catch (requestError) {

        if (!cancelled) {
          setError(getErrorMessage(requestError))
        }

      } finally {

        if (!cancelled) {
          setLoading(false)
        }

      }

    }

    void loadQuality()

    return () => {
      cancelled = true
    }

  }, [datasetId, refreshKey])

  // --------------------------------------------------
  // EMPTY DATASET STATE
  // --------------------------------------------------

  if (!activeDataset) {

    return (
      <section className="flex min-h-[70vh] flex-col items-center justify-center p-8 text-center">

        <div className="mb-6 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-5">

          <ShieldCheck
            size={42}
            className="text-emerald-400"
          />

        </div>

        <h1 className="text-2xl font-semibold">
          Data Quality Center
        </h1>

        <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-400">

          Select or upload a dataset to inspect its quality,
          identify potential issues and review cleaning
          recommendations.

        </p>

        <button
          onClick={onOpenDataHub}
          className="mt-6 rounded-xl bg-rose-600 px-5 py-3 text-sm font-medium text-white hover:bg-rose-500"
        >
          Open Data Hub
        </button>

      </section>
    )

  }

  // --------------------------------------------------
  // LOADING STATE
  // --------------------------------------------------

  if (
    loading ||
    (!error && loadedDatasetId !== datasetId)
  ) {

    return (
      <section className="flex min-h-[65vh] flex-col items-center justify-center gap-4">

        <LoaderCircle
          size={32}
          className="animate-spin text-violet-400"
        />

        <p className="text-sm text-zinc-400">
          Inspecting dataset quality...
        </p>

      </section>
    )

  }

  // --------------------------------------------------
  // ERROR STATE
  // --------------------------------------------------

  if (error || !report) {

    return (
      <section className="flex min-h-[65vh] flex-col items-center justify-center gap-4 p-8 text-center">

        <CircleAlert
          size={36}
          className="text-rose-400"
        />

        <h2 className="text-lg font-semibold">
          Unable to load data quality
        </h2>

        <p className="max-w-lg text-sm text-zinc-400">
          {error || 'Quality information is unavailable.'}
        </p>

        <button
          onClick={() => setRefreshKey((value) => value + 1)}
          className="rounded-xl border border-zinc-700 px-4 py-2 text-sm hover:bg-zinc-800"
        >
          Try again
        </button>

        <button
          onClick={onOpenDataHub}
          className="text-sm text-violet-400"
        >
          Return to Data Hub
        </button>

      </section>
    )

  }

  // --------------------------------------------------
  // DERIVED QUALITY INFORMATION
  // --------------------------------------------------

  const completeness =
    report.after.completeness_percentage

  const completenessColor =
    completeness >= 95
      ? 'text-emerald-400'
      : completeness >= 80
        ? 'text-amber-400'
        : 'text-rose-400'

  const filteredColumns = columns.filter((column) => {

    const matchesSearch =
      column.column_name
        .toLowerCase()
        .includes(search.toLowerCase())

    const hasIssues =
      column.missing_count > 0 ||
      column.requires_review ||
      report.recommendations.some(
        (item) => item.column === column.column_name,
      )

    return matchesSearch && (!issuesOnly || hasIssues)

  })

  const comparison = [
    {
      label: 'Total records',
      before: report.before.rows,
      after: report.after.rows,
    },
    {
      label: 'Total columns',
      before: report.before.columns,
      after: report.after.columns,
    },
    {
      label: 'Missing cells',
      before: report.before.missing_cells,
      after: report.after.missing_cells,
    },
    {
      label: 'Duplicate records',
      before: report.before.duplicate_rows,
      after: report.after.duplicate_rows,
    },
    {
      label: 'Completeness (%)',
      before: report.before.completeness_percentage,
      after: report.after.completeness_percentage,
    },
  ]

  return (

    <section className="mx-auto w-full min-w-0 max-w-[1600px] space-y-6 p-4 md:p-8">

      {/* WORKSPACE HEADER */}

      <header className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-emerald-400">

            <ShieldCheck size={16} />

            Dataset integrity

          </div>

          <h1 className="text-2xl font-semibold md:text-3xl">
            Data Quality Center
          </h1>

          <p className="mt-2 break-all text-sm text-zinc-400">
            Quality inspection for {activeDataset.filename}
          </p>

        </div>

        <button
          onClick={() => setRefreshKey((value) => value + 1)}
          className="flex items-center gap-2 rounded-xl border border-[#353644] bg-[#13141c] px-4 py-2 text-sm hover:bg-[#252734]"
        >

          <RefreshCw size={16} />

          Refresh analysis

        </button>

      </header>

      {/* ORIGINAL DATA SAFETY */}

      <div className={`flex items-center gap-3 rounded-xl border p-4 ${
        report.original_data_preserved
          ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-400'
          : 'border-amber-500/20 bg-amber-500/5 text-amber-400'
      }`}>

        <ShieldCheck size={22} />

        <div>

          <div className="text-sm font-medium">

            {report.original_data_preserved
              ? 'Original dataset preserved'
              : 'Original data preservation not confirmed'}

          </div>

          <p className="mt-1 text-xs text-zinc-400">

            {report.original_data_preserved
              ? 'Cleaning operations are performed on a separate working copy.'
              : 'Review the dataset before further processing.'}

          </p>

        </div>

      </div>

      {/* QUALITY METRICS */}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

        <MetricCard
          label="Data completeness"
          value={`${formatNumber(completeness)}%`}
          description="Populated cells in the cleaned dataset"
          icon={ShieldCheck}
          color={completenessColor}
        />

        <MetricCard
          label="Total records"
          value={formatNumber(report.cleaned_rows)}
          description={`${report.cleaned_columns} columns available`}
          icon={Database}
          color="text-violet-400"
        />

        <MetricCard
          label="Missing values"
          value={formatNumber(report.after.missing_cells)}
          description="Remaining missing cells"
          icon={AlertTriangle}
          color={
            report.after.missing_cells > 0
              ? 'text-amber-400'
              : 'text-emerald-400'
          }
        />

        <MetricCard
          label="Duplicate records"
          value={formatNumber(report.after.duplicate_rows)}
          description={`${formatNumber(report.duplicates_removed)} duplicates removed`}
          icon={Copy}
          color={
            report.after.duplicate_rows > 0
              ? 'text-amber-400'
              : 'text-emerald-400'
          }
        />

      </div>

      {/* COMPLETENESS INDICATOR */}

      <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

        <div className="mb-3 flex items-center justify-between">

          <h2 className="text-sm font-medium">
            Dataset completeness
          </h2>

          <span className={completenessColor}>
            {formatNumber(completeness)}%
          </span>

        </div>

        <div className="h-3 overflow-hidden rounded-full bg-[#252734]">

          <div
            className={`h-full rounded-full transition-all duration-700 ${
              completeness >= 95
                ? 'bg-emerald-500'
                : completeness >= 80
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
            }`}
            style={{
              width: `${Math.max(0, Math.min(100, completeness))}%`,
            }}
          />

        </div>

        <p className="mt-3 text-xs text-zinc-500">
          Completeness measures populated cells, not overall data accuracy.
        </p>

      </div>

      {/* BEFORE AND AFTER COMPARISON */}

      <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

        <div className="mb-5 flex items-center gap-3">

          <GitCompare
            size={21}
            className="text-violet-400"
          />

          <h2 className="text-lg font-semibold">
            Before and after cleaning
          </h2>

        </div>

        <div className="overflow-x-auto">

          <table className="w-full min-w-[500px] text-left text-sm">

            <thead className="text-xs uppercase text-zinc-500">

              <tr>
                <th className="p-3">Metric</th>
                <th className="p-3">Original</th>
                <th className="p-3">Cleaned</th>
                <th className="p-3">Change</th>
              </tr>

            </thead>

            <tbody>

              {comparison.map((item) => {

                const change = item.after - item.before

                return (

                  <tr
                    key={item.label}
                    className="border-t border-[#252734]"
                  >

                    <td className="p-3 text-zinc-300">
                      {item.label}
                    </td>

                    <td className="p-3 text-zinc-400">
                      {formatNumber(item.before)}
                    </td>

                    <td className="p-3 font-medium">
                      {formatNumber(item.after)}
                    </td>

                    <td className="p-3 text-zinc-400">

                      {change > 0 ? '+' : ''}

                      {formatNumber(change)}

                      {item.label === 'Completeness (%)'
                        ? ' pp'
                        : ''}

                    </td>

                  </tr>

                )

              })}

            </tbody>

          </table>

        </div>

      </div>

      {/* COLUMN QUALITY INSPECTION */}

      <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">

          <div>

            <h2 className="text-lg font-semibold">
              Column quality inspection
            </h2>

            <p className="mt-1 text-xs text-zinc-500">
              {filteredColumns.length} of {columns.length} columns
            </p>

          </div>

          <div className="flex flex-wrap items-center gap-3">

            <label className="flex items-center gap-2 text-xs text-zinc-400">

              <input
                type="checkbox"
                checked={issuesOnly}
                onChange={(event) =>
                  setIssuesOnly(event.target.checked)
                }
                className="accent-violet-500"
              />

              Issues only

            </label>

            <div className="flex items-center gap-2 rounded-lg border border-[#353644] bg-[#0b0b0f] px-3 py-2">

              <Search size={15} className="text-zinc-500" />

              <input
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Search columns..."
                aria-label="Search columns"
                className="w-36 bg-transparent text-sm outline-none"
              />

            </div>

          </div>

        </div>

        <div className="max-h-[520px] overflow-auto">

          <table className="w-full min-w-[850px] text-left text-sm">

            <thead className="sticky top-0 bg-[#1b1c26] text-xs text-zinc-400">

              <tr>

                <th className="p-3">Column</th>
                <th className="p-3">Data type</th>
                <th className="p-3">Analytical role</th>
                <th className="p-3">Missing</th>
                <th className="p-3">Unique</th>
                <th className="p-3">Completeness</th>
                <th className="p-3">Status</th>

              </tr>

            </thead>

            <tbody>

              {filteredColumns.map((column) => {

                const columnCompleteness = Math.max(
                  0,
                  Math.min(100, 100 - column.missing_percentage),
                )

                const needsReview =
                  column.missing_count > 0 ||
                  column.requires_review ||
                  report.recommendations.some(
                    (item) => item.column === column.column_name,
                  )

                return (

                  <tr
                    key={column.column_name}
                    className="border-t border-[#252734] hover:bg-white/[0.02]"
                  >

                    <td className="p-3 font-medium">
                      {column.column_name}
                    </td>

                    <td className="p-3 text-zinc-400">
                      {friendlyLabel(column.structural_type)}
                    </td>

                    <td className="p-3 text-zinc-400">
                      {friendlyLabel(column.analytical_role)}
                    </td>

                    <td className="p-3">
                      {formatNumber(column.missing_count)}
                    </td>

                    <td className="p-3">
                      {formatNumber(column.unique_count)}
                    </td>

                    <td className="p-3">

                      <div className="flex items-center gap-2">

                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#252734]">

                          <div
                            className={`h-full rounded-full ${
                              columnCompleteness >= 95
                                ? 'bg-emerald-500'
                                : 'bg-amber-500'
                            }`}
                            style={{
                              width: `${columnCompleteness}%`,
                            }}
                          />

                        </div>

                        <span className="text-xs">
                          {formatNumber(columnCompleteness)}%
                        </span>

                      </div>

                    </td>

                    <td className="p-3">

                      <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs ${
                        needsReview
                          ? 'bg-amber-500/10 text-amber-400'
                          : 'bg-emerald-500/10 text-emerald-400'
                      }`}>

                        {needsReview
                          ? 'Review'
                          : 'No issues flagged'}

                      </span>

                    </td>

                  </tr>

                )

              })}

            </tbody>

          </table>

          {filteredColumns.length === 0 && (

            <p className="p-8 text-center text-sm text-zinc-500">
              No columns match your filters.
            </p>

          )}

        </div>

      </div>

      {/* CLEANING RECOMMENDATIONS */}

      <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

        <div className="mb-5 flex items-center gap-3">

          <Lightbulb
            size={22}
            className="text-amber-400"
          />

          <h2 className="text-lg font-semibold">
            Cleaning recommendations
          </h2>

          <span className="rounded-lg bg-amber-500/10 px-2 py-1 text-xs text-amber-400">
            {report.recommendations_count}
          </span>

        </div>

        {report.recommendations.length === 0 ? (

          <div className="flex items-center gap-3 rounded-xl bg-emerald-500/5 p-4 text-sm text-emerald-400">

            <CheckCircle2 size={20} />

            No cleaning recommendations were generated.

          </div>

        ) : (

          <div className="grid gap-3 lg:grid-cols-2">

            {report.recommendations.map((item, index) => (

              <div
                key={`${item.type}-${item.column}-${index}`}
                className="rounded-xl border border-[#353644] bg-[#0f1017] p-4"
              >

                <div className="flex items-start gap-3">

                  <AlertTriangle
                    size={18}
                    className="mt-1 shrink-0 text-amber-400"
                  />

                  <div className="min-w-0 flex-1">

                    <h3 className="text-sm font-medium">

                      {friendlyLabel(item.type)}

                    </h3>

                    <p className="mt-1 break-all text-xs text-violet-400">

                      {item.column || 'Dataset-level inspection'}

                    </p>

                    <p className="mt-3 text-xs leading-relaxed text-zinc-400">

                      {item.message ||
                        recommendationDescriptions[item.type] ||
                        'Review this recommendation before making changes.'}

                    </p>

                    {item.count !== undefined && (

                      <p className="mt-2 text-xs text-zinc-300">

                        Detected count: {formatNumber(item.count)}

                      </p>

                    )}

                    {item.confidence !== undefined && (

                      <p className="mt-2 text-xs text-zinc-400">

                        Parseable values: {formatNumber(item.confidence * 100)}%

                      </p>

                    )}

                    {item.ambiguous_dates !== undefined && (

                      <p className="mt-2 text-xs text-zinc-400">

                        Ambiguous dates: {formatNumber(item.ambiguous_dates)}

                      </p>

                    )}

                    {item.invalid_iso_dates !== undefined && (

                      <p className="mt-2 text-xs text-zinc-400">

                        Invalid ISO dates: {formatNumber(item.invalid_iso_dates)}

                      </p>

                    )}

                    {item.variants && (

                      <p className="mt-2 break-words text-xs text-zinc-400">

                        Variants: {item.variants.join(', ')}

                      </p>

                    )}

                    <div className="mt-4 inline-block rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-400">

                      {item.requires_approval
                        ? 'Requires review and approval'
                        : 'Informational'}

                    </div>

                  </div>

                </div>

              </div>

            ))}

          </div>

        )}

        <p className="mt-4 text-xs leading-relaxed text-zinc-500">

          Recommendations are advisory. Individual cleaning
          actions cannot be applied from this workspace yet.

        </p>

      </div>

      {/* CLEANING AUDIT HISTORY */}

      <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

        <div className="mb-5 flex items-center gap-3">

          <History
            size={22}
            className="text-violet-400"
          />

          <h2 className="text-lg font-semibold">
            Cleaning audit history
          </h2>

        </div>

        {report.audit_log.length === 0 ? (

          <p className="rounded-xl bg-[#0f1017] p-5 text-sm text-zinc-400">

            No cleaning modifications were recorded.

          </p>

        ) : (

          <div className="space-y-3">

            {report.audit_log.map((entry, index) => (

              <div
                key={`${entry.operation}-${index}`}
                className="flex items-start gap-3 rounded-xl border border-[#252734] p-4"
              >

                <CheckCircle2
                  size={19}
                  className="mt-1 shrink-0 text-emerald-400"
                />

                <div className="min-w-0 flex-1">

                  <h3 className="text-sm font-medium">

                    {friendlyLabel(entry.operation)}

                  </h3>

                  <p className="mt-1 break-all text-xs text-violet-400">

                    {entry.column || 'Dataset-level operation'}

                  </p>

                  <p className="mt-2 text-xs leading-relaxed text-zinc-400">

                    {entry.description}

                  </p>

                  <p className="mt-2 text-xs text-zinc-500">

                    Affected rows: {formatNumber(entry.affected_rows)}

                  </p>

                </div>

              </div>

            ))}

          </div>

        )}

      </div>

      <p className="pb-4 text-center text-xs text-zinc-500">

        DataPrism AI · Data Quality Intelligence ·
        Original data preservation

      </p>

    </section>

  )

}
