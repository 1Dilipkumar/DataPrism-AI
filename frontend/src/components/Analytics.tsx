
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Database,
  Filter,
  Layers3,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import type { Data, Layout, Config } from 'plotly.js'
import {
  getDashboard,
  getErrorMessage,
  type Dataset,
  type KPI,
} from '../api'

const Plot = lazy(() => import('./EclipsePlot'))

interface ChartPoint {
  label: string
  value: number | null
}

interface DashboardChart {
  id: string
  type: 'bar' | 'histogram' | 'line'
  title: string
  x_label: string
  y_label: string
  source_columns: string[]
  data: ChartPoint[]
  aggregation?: string
  distribution_type?: string
  recommended_visualization?: string
  total_groups?: number
  omitted_groups?: number
  excluded_records?: number
  metadata?: {
    aggregation?: string
    distribution_type?: string
    recommended_visualization?: string
    total_groups?: number
    omitted_groups?: number
    excluded_records?: number
  }
}

interface DashboardFilter {
  column: string
  label: string
  type: 'multiselect' | 'date_range'
  options?: string[]
  minimum?: string
  maximum?: string
}

interface Insight {
  id: string
  type: string
  title: string
  message: string
  source_columns: string[]
}

interface AnalyticsDashboard {
  dataset_name: string
  domain: string
  dashboard_title: string
  domain_confidence: string
  kpis: KPI[]
  charts: DashboardChart[]
  filters: DashboardFilter[]
  suggested_questions: string[]
  overview: {
    rows: number
    columns: number
    completeness_percentage: number
    missing_cells: number
    duplicate_rows: number
  }
  warnings: string[]
  requires_domain_confirmation: boolean
  insights?: Insight[]
  intelligence?: {
    version: string
    strategy: string
    ranked_dimensions: string[]
    ranked_measures: string[]
    original_data_modified: boolean
  }
}

interface AnalyticsProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
  onAskQuestion: (question: string) => void
}

const COLORS = [
  '#8B5CF6',
  '#E11D48',
  '#10B981',
  '#06B6D4',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
  '#F97316',
  '#64748B',
]

const KPI_ICONS = [
  Database,
  Activity,
  Layers3,
  TrendingUp,
  BarChart3,
  ChartNoAxesCombined,
]

function formatNumber(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return 'Not available'
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 4,
  }).format(value)
}

function compactNumber(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return 'N/A'
  }

  if (Math.abs(value) < 1000000) {
    return formatNumber(value)
  }

  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(value)
}

function friendlyName(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanTitle(value: string) {
  return friendlyName(value)
    .replace(/\b(\w+)\s+\1\b/gi, '$1')
}

function calculationLabel(value: string) {
  const labels: Record<string, string> = {
    count_rows: 'Record count',
    count_distinct: 'Distinct count',
    sum: 'Sum',
    mean: 'Average',
    count: 'Count',
    percentage: 'Percentage',
  }

  return labels[value] || friendlyName(value)
}

function AnalyticsKPI({
  metric,
  index,
}: {
  metric: KPI
  index: number
}) {
  const Icon = KPI_ICONS[index % KPI_ICONS.length]
  const color = COLORS[index % COLORS.length]

  return (
    <div className="relative min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#13141c] p-5 transition hover:border-violet-500/40">
      <div
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-3xl"
        style={{ backgroundColor: `${color}18` }}
      />

      <div className="relative flex items-start justify-between gap-3">
        <p className="text-sm font-medium leading-relaxed text-slate-400">
          {metric.label}
        </p>

        <div
          className="shrink-0 rounded-xl p-2.5"
          style={{
            color,
            backgroundColor: `${color}18`,
          }}
        >
          <Icon size={19} />
        </div>
      </div>

      <div
        className="relative mt-4 break-words text-3xl font-semibold tracking-tight text-white"
        title={formatNumber(metric.value)}
      >
        {compactNumber(metric.value)}
      </div>

      {metric.value != null &&
        Math.abs(metric.value) >= 1000000 && (
          <p className="mt-1 text-xs text-slate-400">
            Exact: {formatNumber(metric.value)}
          </p>
        )}

      <div className="mt-4 border-t border-white/5 pt-3 text-xs leading-relaxed text-slate-500">
        {calculationLabel(metric.calculation)}

        {metric.source_column && (
          <span>
            {' · '}
            {friendlyName(metric.source_column)}
          </span>
        )}
      </div>
    </div>
  )
}

function AnalyticsChart({
  chart,
}: {
  chart: DashboardChart
}) {
  const [expanded, setExpanded] = useState(true)

  const recommended =
    chart.recommended_visualization ??
    chart.metadata?.recommended_visualization

  const aggregation =
    chart.aggregation ??
    chart.metadata?.aggregation

  const distribution =
    chart.distribution_type ??
    chart.metadata?.distribution_type

  const omitted =
    chart.omitted_groups ??
    chart.metadata?.omitted_groups

  const excluded =
    chart.excluded_records ??
    chart.metadata?.excluded_records

  const points = chart.data.filter(
    (point) =>
      typeof point.value === 'number' &&
      Number.isFinite(point.value)
  )

  const labels = points.map((point) => point.label)
  const values = points.map((point) => Number(point.value))

  const percentage =
    aggregation === 'percentage' ||
    chart.y_label.includes('%') ||
    recommended === 'donut'

  const canDonut =
    percentage &&
    values.length >= 2 &&
    values.every((value) => value >= 0) &&
    Math.abs(
      values.reduce((sum, value) => sum + value, 0) - 100
    ) < 0.1

  const [visualization, setVisualization] = useState<
    'auto' | 'bar' | 'donut'
  >('auto')

  const donut =
    canDonut &&
    (
      visualization === 'donut' ||
      (
        visualization === 'auto' &&
        recommended === 'donut'
      )
    )

  const horizontal = chart.type === 'bar' && !donut

  const chartHeight = horizontal
    ? Math.max(340, labels.length * 35 + 100)
    : 370

  const numericFormat = percentage
    ? ',.2~f'
    : ',.4~f'

  const numericSuffix = percentage ? '%' : ''

  const hoverValue =
    `%{${horizontal ? 'x' : 'y'}:${numericFormat}}${numericSuffix}`

  let traces: Data[]

  if (donut) {
    traces = [
      {
        type: 'pie',
        labels,
        values,
        hole: 0.68,
        sort: false,
        direction: 'clockwise',
        textinfo: 'percent',
        textposition: 'inside',
        marker: {
          colors: COLORS,
          line: {
            color: '#13141c',
            width: 3,
          },
        },
        hovertemplate:
          '%{label}<br>%{value:,.2f}%<extra></extra>',
      },
    ]
  } else if (chart.type === 'line') {
    traces = [
      {
        type: 'scatter',
        mode: 'lines+markers',
        x: labels,
        y: values,
        line: {
          color: '#8B5CF6',
          width: 3,
        },
        marker: {
          color: '#A78BFA',
          size: 7,
        },
        hovertemplate:
          `%{x}<br>${hoverValue}<extra></extra>`,
      },
    ]
  } else {
    traces = [
      {
        type: 'bar',
        orientation: horizontal ? 'h' : 'v',
        x: horizontal ? values : labels,
        y: horizontal ? labels : values,
        marker: {
          color: horizontal
            ? labels.map(
                (_, index) => COLORS[index % COLORS.length]
              )
            : '#8B5CF6',
          line: {
            width: 0,
          },
        },
        hovertemplate: horizontal
          ? `%{y}<br>${hoverValue}<extra></extra>`
          : `%{x}<br>${hoverValue}<extra></extra>`,
      },
    ]
  }

  const layout: Partial<Layout> = {
    autosize: true,
    height: chartHeight,
    paper_bgcolor: '#13141c',
    plot_bgcolor: '#13141c',
    font: {
      family: 'Inter, system-ui, sans-serif',
      color: '#CBD5E1',
      size: 12,
    },
    margin: {
      l: horizontal ? 145 : 75,
      r: 30,
      t: 35,
      b: donut ? 80 : 85,
    },
    showlegend: donut,
    legend: {
      orientation: 'h',
      x: 0.5,
      xanchor: 'center',
      y: -0.12,
      font: {
        size: 11,
      },
    },
    hoverlabel: {
      bgcolor: '#252734',
      bordercolor: '#8B5CF6',
      font: {
        color: '#FFFFFF',
        size: 13,
      },
    },
    bargap: 0.25,
    xaxis: {
      automargin: true,
      type: horizontal
        ? 'linear'
        : chart.type === 'line'
          ? 'date'
          : 'category',
      title: {
        text: horizontal
          ? chart.y_label
          : chart.x_label,
      },
      tickformat: horizontal
        ? numericFormat
        : undefined,
      ticksuffix: horizontal
        ? numericSuffix
        : undefined,
      gridcolor: '#252734',
      zerolinecolor: '#353744',
      showgrid: horizontal,
    },
    yaxis: {
      automargin: true,
      type: horizontal ? 'category' : 'linear',
      autorange: horizontal ? 'reversed' : true,
      title: {
        text: horizontal ? '' : chart.y_label,
      },
      tickformat: horizontal
        ? undefined
        : numericFormat,
      ticksuffix: horizontal
        ? undefined
        : numericSuffix,
      gridcolor: '#252734',
      zerolinecolor: '#353744',
      showgrid: !horizontal,
    },
    annotations: donut
      ? [
          {
            text: 'Contribution<br>100%',
            x: 0.5,
            y: 0.5,
            xref: 'paper',
            yref: 'paper',
            showarrow: false,
            font: {
              color: '#FFFFFF',
              size: 15,
            },
          },
        ]
      : [],
  }

  const config: Partial<Config> = {
    responsive: true,
    displaylogo: false,
    displayModeBar: true,
    scrollZoom: false,
    toImageButtonOptions: {
      format: 'png',
      filename: chart.id,
      scale: 2,
      width: 1200,
      height: 800,
    },
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#13141c]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/5 p-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-white">
            {cleanTitle(chart.title)}
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            {chart.source_columns
              .map(friendlyName)
              .join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canDonut && expanded && (
            <div className="flex rounded-lg border border-white/10 bg-black/20 p-1">
              <button
                onClick={() => setVisualization('bar')}
                className={`rounded-md px-3 py-1.5 text-xs ${
                  !donut
                    ? 'bg-violet-500/20 text-violet-300'
                    : 'text-slate-400'
                }`}
              >
                Bar
              </button>

              <button
                onClick={() => setVisualization('donut')}
                className={`rounded-md px-3 py-1.5 text-xs ${
                  donut
                    ? 'bg-violet-500/20 text-violet-300'
                    : 'text-slate-400'
                }`}
              >
                Donut
              </button>
            </div>
          )}

          <button
            onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? 'Collapse chart' : 'Expand chart'}
            className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            {expanded
              ? <ChevronUp size={18} />
              : <ChevronDown size={18} />}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          {points.length ? (
            <Suspense
              fallback={
                <div className="flex h-80 items-center justify-center">
                  <LoaderCircle className="animate-spin text-violet-400" />
                </div>
              }
            >
              <Plot
                data={traces}
                layout={layout}
                config={config}
                useResizeHandler
                style={{
                  width: '100%',
                  height: `${chartHeight}px`,
                }}
              />
            </Suspense>
          ) : (
            <div className="p-12 text-center text-sm text-slate-400">
              No valid numerical values available.
            </div>
          )}

          <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/5 px-5 py-3 text-xs text-slate-500">
            <span>
              {points.length} displayed groups or values
            </span>

            {distribution === 'discrete' && (
              <span>Exact observed value frequencies</span>
            )}

            {distribution === 'continuous' && (
              <span>Calculated frequency intervals</span>
            )}

            {percentage && (
              <span>Share of reported dataset total</span>
            )}

            {chart.type === 'line' && (
              <span>Missing periods are not imputed</span>
            )}

            {!!omitted && (
              <span>{omitted} additional groups</span>
            )}

            {!!excluded && (
              <span>{excluded} records excluded</span>
            )}

            {points.length !== chart.data.length && (
              <span>Unavailable values omitted</span>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function InsightCards({
  insights,
}: {
  insights: Insight[]
}) {
  if (!insights.length) return null

  return (
    <section>
      <div className="mb-4 flex items-center gap-3">
        <div className="rounded-xl bg-violet-500/10 p-2.5 text-violet-400">
          <Sparkles size={20} />
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white">
            Intelligence Highlights
          </h2>
          <p className="text-xs text-slate-500">
            Automatically calculated from your dataset
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {insights.map((insight, index) => (
          <div
            key={insight.id || index}
            className="rounded-2xl border border-violet-500/20 bg-gradient-to-br from-violet-500/10 to-[#13141c] p-5"
          >
            <TrendingUp
              size={21}
              className="mb-4 text-violet-400"
            />

            <h3 className="font-semibold text-white">
              {cleanTitle(insight.title)}
            </h3>

            <p className="mt-3 text-sm leading-7 text-slate-300">
              {insight.message}
            </p>

            <p className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-500">
              Source:{' '}
              {insight.source_columns
                ?.map(friendlyName)
                .join(', ')}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}


interface FilterContext {
  active: boolean
  original_rows: number
  filtered_rows: number
  retained_percentage: number
  applied_filters: Record<string, string[]>
  original_data_modified: boolean
}

interface FilterPayload {
  selections: Record<string, string[]>
  date_ranges: Record<string, string[]>
}

function AvailableFilters({
  filters,
  datasetId,
  onApply,
}: {
  filters: DashboardFilter[]
  datasetId: string
  onApply: (
    dashboard: AnalyticsDashboard,
    context: FilterContext
  ) => void
}) {
  const [expanded, setExpanded] = useState(true)

  const [selections, setSelections] = useState<
    Record<string, string[]>
  >({})

  const [dateRanges, setDateRanges] = useState<
    Record<string, string[]>
  >({})

  const [applied, setApplied] =
    useState<FilterContext | null>(null)

  const [busy, setBusy] = useState(false)
  const [filterError, setFilterError] = useState('')

  const [search, setSearch] = useState<
    Record<string, string>
  >({})

  const selectedCount =
    Object.values(selections).reduce(
      (sum, values) => sum + values.length,
      0
    ) +
    Object.values(dateRanges).filter(
      (values) => values.some(Boolean)
    ).length

  function toggleValue(column: string, value: string) {
    setSelections((previous) => {
      const current = previous[column] || []

      return {
        ...previous,
        [column]: current.includes(value)
          ? current.filter((item) => item !== value)
          : [...current, value],
      }
    })
  }

  function toggleAll(filter: DashboardFilter) {
    const options = filter.options || []
    const current = selections[filter.column] || []

    const allSelected = options.every(
      (option) => current.includes(option)
    )

    setSelections((previous) => ({
      ...previous,
      [filter.column]: allSelected ? [] : [...options],
    }))
  }

  function updateDate(
    column: string,
    index: number,
    value: string
  ) {
    setDateRanges((previous) => {
      const range = [
        ...(previous[column] || ['', '']),
      ]

      range[index] = value

      return {
        ...previous,
        [column]: range,
      }
    })
  }

  async function applyFilters(reset = false) {
    if (busy) return

    setFilterError('')

    const payload: FilterPayload = {
      selections: {},
      date_ranges: {},
    }

    if (!reset) {
      for (const [column, values] of Object.entries(selections)) {
        if (values.length) {
          payload.selections[column] = values
        }
      }

      for (const [column, range] of Object.entries(dateRanges)) {
        if (!range.some(Boolean)) continue

        if (!range[0] || !range[1]) {
          setFilterError(
            `Select both dates for ${friendlyName(column)}.`
          )
          return
        }

        if (range[0] > range[1]) {
          setFilterError(
            `Invalid date range for ${friendlyName(column)}.`
          )
          return
        }

        payload.date_ranges[column] = range
      }
    }

    setBusy(true)

    try {
      const response = await fetch(
        `/api/datasets/${encodeURIComponent(datasetId)}/dashboard/filter`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Unable to apply dashboard filters.'
        )
      }

      if (
        !Array.isArray(data.kpis) ||
        !Array.isArray(data.charts) ||
        !data.filter_context
      ) {
        throw new Error('Invalid filtered dashboard response.')
      }

      setApplied(data.filter_context)

      onApply(
        data as AnalyticsDashboard,
        data.filter_context as FilterContext
      )

      if (reset) {
        setSelections({})
        setDateRanges({})
        setSearch({})
      }
    } catch (error) {
      setFilterError(
        error instanceof Error
          ? error.message
          : 'Filtering failed. Please try again.'
      )
    } finally {
      setBusy(false)
    }
  }

  if (!filters.length) return null

  return (
    <section className="rounded-2xl border border-violet-500/20 bg-[#13141c]">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-3 text-left"
        >
          <div className="rounded-xl bg-violet-500/10 p-2.5 text-violet-400">
            <Filter size={20} />
          </div>

          <div>
            <h2 className="font-semibold text-white">
              Dashboard Filters
            </h2>

            <p className="mt-1 text-xs text-slate-400">
              {filters.length} available dimensions
              {' · '}
              {selectedCount} draft selections
            </p>
          </div>

          {expanded
            ? <ChevronUp size={17} />
            : <ChevronDown size={17} />}
        </button>

        <div className="flex items-center gap-3">
          <button
            disabled={busy}
            onClick={() => applyFilters(true)}
            className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-40"
          >
            Reset
          </button>

          <button
            disabled={busy}
            onClick={() => applyFilters()}
            className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-50"
          >
            {busy
              ? <LoaderCircle size={16} className="animate-spin" />
              : <Filter size={16} />}

            {busy ? 'Calculating...' : 'Apply Filters'}
          </button>
        </div>
      </div>

      {applied?.active && (
        <div className="mx-5 mb-5 rounded-xl border border-violet-500/20 bg-violet-500/5 p-4">
          <div className="flex flex-wrap justify-between gap-3">
            <p className="text-sm font-medium text-violet-300">
              Filtered dataset
            </p>

            <p className="text-sm text-white">
              {formatNumber(applied.filtered_rows)}
              {' / '}
              {formatNumber(applied.original_rows)} records
            </p>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/5">
            <div
              className="h-full rounded-full bg-violet-500 transition-all duration-500"
              style={{
                width: `${applied.retained_percentage}%`,
              }}
            />
          </div>

          <p className="mt-2 text-xs text-slate-400">
            {formatNumber(applied.retained_percentage)}%
            of original records retained
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(applied.applied_filters).map(
              ([column, values]) => (
                <span
                  key={column}
                  className="rounded-lg bg-violet-500/10 px-3 py-1.5 text-xs text-violet-300"
                >
                  {friendlyName(column)}: {values.join(', ')}
                </span>
              )
            )}
          </div>
        </div>
      )}

      {filterError && (
        <div className="mx-5 mb-5 rounded-xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-300">
          {filterError}
        </div>
      )}

      {expanded && (
        <div className="border-t border-white/5 p-5">
          <p className="mb-5 text-xs leading-6 text-slate-400">
            Select multiple values within a dimension.
            Different dimensions are combined together.
            Click Apply Filters to recalculate the dashboard.
            AI Chat continues to use the full dataset.
          </p>

          <fieldset
            disabled={busy}
            className="grid min-w-0 gap-4 md:grid-cols-2 2xl:grid-cols-3 disabled:opacity-50"
          >
            {filters.map((filter) => {
              const selected =
                selections[filter.column] || []

              const query =
                search[filter.column] || ''

              const options =
                filter.options || []

              const visibleOptions = options.filter(
                (option) =>
                  option.toLowerCase().includes(
                    query.toLowerCase()
                  )
              )

              return (
                <div
                  key={filter.column}
                  className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-4"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">
                      {friendlyName(filter.label)}
                    </h3>

                    {filter.type === 'multiselect' && (
                      <span className="text-xs text-violet-400">
                        {selected.length} selected
                      </span>
                    )}
                  </div>

                  {filter.type === 'multiselect' ? (
                    <>
                      {options.length > 6 && (
                        <input
                          type="search"
                          placeholder="Search values..."
                          value={query}
                          onChange={(event) =>
                            setSearch((previous) => ({
                              ...previous,
                              [filter.column]: event.target.value,
                            }))
                          }
                          className="mb-3 w-full rounded-lg border border-white/10 bg-[#13141c] px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                        />
                      )}

                      <button
                        onClick={() => toggleAll(filter)}
                        className="mb-3 text-xs text-violet-400 hover:text-violet-300"
                      >
                        {options.length > 0 &&
                          options.every(
                            (option) => selected.includes(option)
                          )
                          ? 'Clear selection'
                          : 'Select all'}
                      </button>

                      <div className="max-h-48 space-y-1 overflow-y-auto">
                        {visibleOptions.map((option) => (
                          <label
                            key={option}
                            className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5"
                          >
                            <input
                              type="checkbox"
                              checked={selected.includes(option)}
                              onChange={() =>
                                toggleValue(filter.column, option)
                              }
                              className="h-4 w-4 shrink-0 accent-violet-600"
                            />

                            <span className="break-all text-sm text-slate-300">
                              {option}
                            </span>
                          </label>
                        ))}

                        {!visibleOptions.length && (
                          <p className="py-3 text-xs text-slate-500">
                            No matching values.
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="space-y-3">
                      {[0, 1].map((index) => (
                        <label
                          key={index}
                          className="block"
                        >
                          <span className="mb-2 block text-xs text-slate-400">
                            {index === 0
                              ? 'Start date'
                              : 'End date'}
                          </span>

                          <input
                            type="date"
                            min={filter.minimum?.slice(0, 10)}
                            max={filter.maximum?.slice(0, 10)}
                            value={
                              dateRanges[filter.column]?.[index] || ''
                            }
                            onChange={(event) =>
                              updateDate(
                                filter.column,
                                index,
                                event.target.value
                              )
                            }
                            className="w-full rounded-lg border border-white/10 bg-[#13141c] p-2.5 text-sm text-white [color-scheme:dark]"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </fieldset>
        </div>
      )}
    </section>
  )
}


export default function Analytics({
  activeDataset,
  onOpenDataHub,
  onAskQuestion,
}: AnalyticsProps) {
  const [dashboard, setDashboard] =
    useState<AnalyticsDashboard | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [loadedDatasetId, setLoadedDatasetId] = useState('')

  const datasetId = activeDataset?.dataset_id

  useEffect(() => {
    let cancelled = false

    if (!datasetId) {
      setDashboard(null)
      setLoadedDatasetId('')
      setLoading(false)
      setError('')
      return
    }

    setLoading(true)
    setError('')
    setDashboard(null)

    getDashboard(datasetId)
      .then((response) => {
        if (cancelled) return

        const data =
          response as unknown as AnalyticsDashboard

        if (
          !Array.isArray(data.kpis) ||
          !Array.isArray(data.charts) ||
          !Array.isArray(data.filters) ||
          !Array.isArray(data.suggested_questions) ||
          !data.overview
        ) {
          throw new Error('Invalid dashboard response')
        }

        setDashboard(data)
        setLoadedDatasetId(datasetId)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getErrorMessage(err))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [datasetId, refreshKey])

  if (!activeDataset) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-violet-500/10 text-violet-400">
            <ChartNoAxesCombined size={38} />
          </div>

          <h1 className="text-2xl font-semibold text-white">
            Adaptive Analytics
          </h1>

          <p className="mt-4 text-sm leading-7 text-slate-400">
            Upload a dataset to automatically generate
            intelligent dashboards, business metrics,
            visualizations and analytical insights.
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

  if (error) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-red-500/20 bg-red-500/5 p-6">
          <CircleAlert className="mb-3 text-red-400" />

          <h2 className="font-semibold text-white">
            Dashboard unavailable
          </h2>

          <p className="mt-3 text-sm text-slate-400">
            {error}
          </p>

          <p className="mt-2 text-xs text-slate-500">
            If the backend restarted, upload your dataset again.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={() => setRefreshKey((value) => value + 1)}
              className="rounded-lg bg-violet-600 px-4 py-2 text-sm text-white"
            >
              Retry
            </button>

            <button
              onClick={onOpenDataHub}
              className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300"
            >
              Data Hub
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (
    loading ||
    !dashboard ||
    loadedDatasetId !== datasetId
  ) {
    return (
      <div className="flex min-h-[65vh] flex-col items-center justify-center gap-4">
        <LoaderCircle
          size={36}
          className="animate-spin text-violet-400"
        />
        <p className="text-sm text-slate-400">
          Preparing intelligent analytics...
        </p>
      </div>
    )
  }

  const completeness =
    dashboard.overview.completeness_percentage

  return (
    <section className="mx-auto w-full min-w-0 max-w-[1920px] space-y-7 p-4 md:p-6">
      <header className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#1b152b] via-[#13141c] to-[#13141c] p-6 md:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-5">
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-300">
                {dashboard.domain}
              </span>

              {dashboard.intelligence && (
                <span className="text-xs text-slate-400">
                  Intelligence v{dashboard.intelligence.version}
                </span>
              )}
            </div>

            <h1 className="text-3xl font-semibold tracking-tight text-white md:text-4xl">
              {dashboard.dashboard_title}
            </h1>

            <p className="mt-3 break-all text-sm text-slate-400">
              {dashboard.dataset_name}
            </p>
          </div>

          <button
            onClick={() => setRefreshKey((value) => value + 1)}
            className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300 transition hover:bg-white/10"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        <div className="relative mt-7 flex flex-wrap gap-x-8 gap-y-4 border-t border-white/10 pt-5">
          <div>
            <p className="text-xs text-slate-500">
              Records
            </p>
            <p className="mt-1 font-semibold text-white">
              {formatNumber(dashboard.overview.rows)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Columns
            </p>
            <p className="mt-1 font-semibold text-white">
              {dashboard.overview.columns}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Data completeness
            </p>
            <p className="mt-1 font-semibold text-emerald-400">
              {formatNumber(completeness)}%
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Domain confidence
            </p>
            <p className="mt-1 font-semibold capitalize text-violet-300">
              {dashboard.domain_confidence}
            </p>
          </div>
        </div>
      </header>

      {dashboard.requires_domain_confirmation && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-300">
          The detected domain requires confirmation.
          Review the dataset before relying on domain-specific metrics.
        </div>
      )}

      {!!dashboard.warnings?.length && (
        <div className="space-y-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
          {dashboard.warnings.map((warning, index) => (
            <p
              key={index}
              className="text-sm text-amber-300"
            >
              {warning}
            </p>
          ))}
        </div>
      )}

      <section>
        <div className="mb-4 flex items-center gap-3">
          <Activity
            size={21}
            className="text-violet-400"
          />

          <h2 className="text-lg font-semibold text-white">
            Key Performance Indicators
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
          {dashboard.kpis.map((metric, index) => (
            <AnalyticsKPI
              key={metric.id}
              metric={metric}
              index={index}
            />
          ))}
        </div>
      </section>

      <InsightCards insights={dashboard.insights ?? []} />

      <section>
        <div className="mb-4 flex items-center gap-3">
          <ChartNoAxesCombined
            size={21}
            className="text-violet-400"
          />

          <h2 className="text-lg font-semibold text-white">
            Visual Intelligence
          </h2>
        </div>

        <div className="grid min-w-0 gap-5 xl:grid-cols-2">
          {dashboard.charts
            .filter((chart) =>
              ['bar', 'histogram', 'line'].includes(chart.type)
            )
            .map((chart) => (
              <AnalyticsChart
                key={`${datasetId}-${chart.id}`}
                chart={chart}
              />
            ))}
        </div>

        {!dashboard.charts.length && (
          <div className="rounded-2xl border border-white/10 p-8 text-center text-sm text-slate-400">
            No suitable visualizations were identified.
          </div>
        )}
      </section>

      
<AvailableFilters
  key={`${activeDataset.dataset_id}-${refreshKey}`}
  filters={dashboard.filters}
  datasetId={activeDataset.dataset_id}
  onApply={(filteredDashboard) => {
    setDashboard(filteredDashboard)
  }}
/>


      <section className="rounded-2xl border border-white/10 bg-[#13141c] p-5">
        <div className="mb-5 flex items-center gap-3">
          <Sparkles
            size={21}
            className="text-violet-400"
          />

          <div>
            <h2 className="font-semibold text-white">
              Explore with DataPrism AI
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Intelligent questions tailored to your data
            </p>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          {dashboard.suggested_questions.map(
            (question, index) => (
              <button
                key={index}
                onClick={() => onAskQuestion(question)}
                className="group flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left text-sm leading-relaxed text-slate-300 transition hover:border-violet-500/40 hover:bg-violet-500/5"
              >
                <span>{question}</span>

                <ArrowUpRight
                  size={17}
                  className="shrink-0 text-slate-500 group-hover:text-violet-400"
                />
              </button>
            )
          )}
        </div>
      </section>

      <footer className="flex items-start gap-3 rounded-xl border border-emerald-500/10 bg-emerald-500/[0.03] p-4">
        <ShieldCheck
          size={19}
          className="shrink-0 text-emerald-400"
        />

        <p className="text-xs leading-6 text-slate-500">
          Analytics are calculated from the cleaned dataset.
          Original uploaded data is preserved. Currency,
          accounting revenue and business meaning are not
          assumed without supporting dataset information.
          Automated insights should be reviewed before
          making business decisions.
        </p>
      </footer>
    </section>
  )
}
