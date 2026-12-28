
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
  Grid3X3,
  LoaderCircle,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'

import type {
  Data,
  Layout,
  Config,
} from 'plotly.js'

import type { Dataset } from '../api'

const Plot = lazy(
  () => import('./EclipsePlot')
)


// --------------------------------------------------
// TYPES
// --------------------------------------------------

type Mode =
  | 'forecast'
  | 'anomalies'
  | 'correlation'
  | 'train'

interface PredictiveProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
}

interface Capabilities {
  rows: number
  numeric_columns: string[]
  date_columns: string[]
  categorical_columns: string[]
  excluded_columns: string[]

  available_analyses: {
    forecasting: boolean
    anomaly_detection: boolean
    correlation: boolean
    predictive_modelling: boolean
  }
}

interface ForecastPoint {
  date: string
  prediction: number | null
  lower_estimate: number | null
  upper_estimate: number | null
}

interface HistoryPoint {
  date: string
  value: number | null
}

interface AnomalyPoint {
  row_number: number
  value: number | null
  anomaly_score: number | null
  direction: string
}

interface Relationship {
  variable_1: string
  variable_2: string
  correlation: number
  sample_size: number
  direction: string
  strength: string
}

interface FeatureImportance {
  feature: string
  importance_percentage: number
}

interface PredictionExample {
  actual: number | string | null
  predicted: number | string | null
}

interface AnalysisResult {
  status: string
  analysis: string
  dataset_id: string
  model?: string
  task?: string
  column?: string
  target?: string
  method?: string
  frequency?: string
  aggregation?: string
  value_column?: string
  historical_periods?: number
  forecast_periods?: number
  excluded_rows?: number
  training_records?: number
  testing_records?: number
  eligible_records?: number
  sampled?: boolean
  anomaly_count?: number
  anomaly_percentage?: number
  valid_records?: number
  missing_records?: number
  lower_bound?: number
  upper_bound?: number
  truncated?: boolean
  columns?: string[]
  matrix?: (number | null)[][]
  sample_counts?: number[][]
  relationships?: Relationship[]
  history?: HistoryPoint[]
  forecast?: ForecastPoint[]
  anomalies?: AnomalyPoint[]

  distribution?: {
    lower: number
    upper: number
    count: number
  }[]

  feature_importance?: FeatureImportance[]
  prediction_examples?: PredictionExample[]

  validation?: {
    method?: string
    mae?: number
    rmse?: number
    baseline_mae?: number
    training_periods?: number
    testing_periods?: number

    metrics?: Record<
      string,
      number | null
    >

    candidate_models?: {
      model: string
      mae: number
    }[]
  }

  warnings?: string[]
  original_data_modified?: boolean
}


// --------------------------------------------------
// CONFIGURATION
// --------------------------------------------------

const MODES = [
  {
    id: 'forecast' as const,
    title: 'Forecasting',
    description:
      'Estimate future time-series values',
    icon: TrendingUp,
    capability: 'forecasting' as const,
  },
  {
    id: 'anomalies' as const,
    title: 'Anomaly Detection',
    description:
      'Discover unusual observations',
    icon: Activity,
    capability: 'anomaly_detection' as const,
  },
  {
    id: 'correlation' as const,
    title: 'Correlation',
    description:
      'Explore statistical relationships',
    icon: Grid3X3,
    capability: 'correlation' as const,
  },
  {
    id: 'train' as const,
    title: 'Predictive Modelling',
    description:
      'Train and evaluate ML models',
    icon: BrainCircuit,
    capability: 'predictive_modelling' as const,
  },
]

const COLORS = {
  purple: '#8b5cf6',
  lightPurple: '#c4b5fd',
  green: '#10b981',
  red: '#e11d48',
  blue: '#38bdf8',
  amber: '#f59e0b',
}

const INPUT_CLASS =
  'w-full rounded-xl border border-white/10 ' +
  'bg-[#0e0f16] px-3 py-3 text-sm text-slate-200 ' +
  'outline-none focus:border-violet-500/60'

const PANEL_CLASS =
  'rounded-2xl border border-white/10 ' +
  'bg-[#13141c] p-5'


// --------------------------------------------------
// UTILITIES
// --------------------------------------------------

function formatNumber(
  value: unknown,
  decimals = 4,
): string {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return '—'
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: decimals,
  }).format(value)
}

function friendlyName(value: string) {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    )
}

function formatMetric(
  key: string,
  value: number | null,
) {
  if (
    value === null ||
    !Number.isFinite(value)
  ) {
    return '—'
  }

  if (
    key.includes('accuracy') ||
    key.includes('f1')
  ) {
    return `${formatNumber(value * 100, 2)}%`
  }

  return formatNumber(value)
}

async function requestJSON(
  url: string,
  signal: AbortSignal,
  payload?: Record<string, unknown>,
) {
  const response = await fetch(url, {
    method: payload ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      ...(payload
        ? {
            'Content-Type': 'application/json',
          }
        : {}),
    },
    body: payload
      ? JSON.stringify(payload)
      : undefined,
    signal,
  })

  const data = await response.json()

  if (!response.ok) {
    const detail = data?.detail

    const message =
      typeof detail === 'string'
        ? detail
        : typeof detail?.message === 'string'
          ? detail.message
          : Array.isArray(detail)
            ? detail
                .map((item) => item.msg)
                .join('; ')
            : `Request failed (${response.status}).`

    throw new Error(message)
  }

  return data
}

function downloadResult(
  result: AnalysisResult,
) {
  const blob = new Blob(
    [JSON.stringify(result, null, 2)],
    { type: 'application/json' },
  )

  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')

  link.href = url
  link.download =
    `eclipse-${result.analysis}-${Date.now()}.json`

  document.body.appendChild(link)

  link.click()
  link.remove()

  window.setTimeout(
    () => URL.revokeObjectURL(url),
    1000,
  )
}


// --------------------------------------------------
// REUSABLE UI
// --------------------------------------------------

function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="block space-y-2">
      <span className="text-xs font-medium text-slate-400">
        {label}
      </span>

      {children}
    </label>
  )
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail?: string
}) {
  return (
    <div className={PANEL_CLASS}>
      <p className="text-xs text-slate-400">
        {label}
      </p>

      <p className="mt-3 break-all text-2xl font-semibold text-white">
        {value}
      </p>

      {detail && (
        <p className="mt-2 text-xs leading-5 text-slate-500">
          {detail}
        </p>
      )}
    </div>
  )
}

function Notice({
  children,
}: {
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-500/15 bg-amber-500/5 p-4 text-xs leading-6 text-amber-200">

      <AlertTriangle
        size={17}
        className="mt-0.5 shrink-0"
      />

      <div>{children}</div>
    </div>
  )
}

function ChartPanel({
  title,
  data,
  layout,
  height = 380,
}: {
  title: string
  data: Data[]
  layout?: Partial<Layout>
  height?: number
}) {
  const config: Partial<Config> = {
    responsive: true,
    displaylogo: false,
    scrollZoom: false,

    toImageButtonOptions: {
      format: 'png',
      filename: 'eclipse-predictive-chart',
      width: 1200,
      height: 800,
      scale: 2,
    },
  }

  return (
    <section className={`${PANEL_CLASS} min-w-0`}>

      <h3 className="mb-4 text-sm font-semibold text-white">
        {title}
      </h3>

      <Suspense
        fallback={
          <div
            className="flex items-center justify-center gap-3 text-sm text-slate-400"
            style={{ height }}
          >
            <LoaderCircle
              size={18}
              className="animate-spin"
            />

            Loading visualization...
          </div>
        }
      >
        <Plot
          data={data}
          layout={{
            autosize: true,
            height,
            paper_bgcolor: 'transparent',
            plot_bgcolor: 'transparent',

            font: {
              color: '#a1a1aa',
              size: 11,
            },

            margin: {
              l: 65,
              r: 25,
              t: 25,
              b: 65,
            },

            xaxis: {
              gridcolor: '#ffffff09',
              automargin: true,
            },

            yaxis: {
              gridcolor: '#ffffff09',
              automargin: true,
            },

            legend: {
              orientation: 'h',
              y: -0.2,
            },

            ...layout,
          }}
          config={config}
          useResizeHandler
          style={{
            width: '100%',
            height,
          }}
        />
      </Suspense>
    </section>
  )
}

function ResultTable({
  headers,
  rows,
}: {
  headers: string[]
  rows: (string | number | null)[][]
}) {
  return (
    <div className="max-h-[400px] overflow-auto rounded-xl border border-white/5">

      <table className="w-full text-left text-xs">

        <thead className="sticky top-0 bg-[#1b1c26]">

          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="whitespace-nowrap px-4 py-3 font-medium text-slate-400"
              >
                {header}
              </th>
            ))}
          </tr>

        </thead>

        <tbody>
          {rows.map((row, index) => (
            <tr
              key={index}
              className="border-t border-white/5 hover:bg-white/[0.025]"
            >
              {row.map((value, position) => (
                <td
                  key={position}
                  className="whitespace-nowrap px-4 py-3 text-slate-300"
                >
                  {typeof value === 'number'
                    ? formatNumber(value)
                    : value ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>

      </table>
    </div>
  )
}


// --------------------------------------------------
// FORECAST RESULTS
// --------------------------------------------------

function ForecastResults({
  result,
}: {
  result: AnalysisResult
}) {
  const history = result.history ?? []
  const forecast = result.forecast ?? []

  const last = history.at(-1)

  const forecastDates = [
    ...(last ? [last.date] : []),
    ...forecast.map((point) => point.date),
  ]

  const forecastValues = [
    ...(last ? [last.value] : []),
    ...forecast.map(
      (point) => point.prediction
    ),
  ]

  const data: Data[] = [
    {
      type: 'scatter',
      mode: 'lines',
      name: 'Historical',
      x: history.map((point) => point.date),
      y: history.map((point) => point.value),

      line: {
        color: COLORS.blue,
        width: 2,
      },
    },
    {
      type: 'scatter',
      mode: 'lines',
      name: 'Lower estimate',
      x: forecast.map((point) => point.date),
      y: forecast.map(
        (point) => point.lower_estimate
      ),

      line: {
        width: 0,
      },

      hoverinfo: 'skip',
      showlegend: false,
    },
    {
      type: 'scatter',
      mode: 'lines',
      name: 'Approximate error band',
      x: forecast.map((point) => point.date),
      y: forecast.map(
        (point) => point.upper_estimate
      ),

      fill: 'tonexty',
      fillcolor: 'rgba(139,92,246,0.15)',

      line: {
        width: 0,
      },

      hoverinfo: 'skip',
    },
    {
      type: 'scatter',
      mode: 'lines+markers',
      name: 'Forecast',
      x: forecastDates,
      y: forecastValues,

      line: {
        color: COLORS.lightPurple,
        width: 2,
        dash: 'dash',
      },

      marker: {
        size: 5,
      },
    },
  ]

  const validation = result.validation

  const mae = validation?.mae
  const baseline = validation?.baseline_mae

  const improvement =
    typeof mae === 'number' &&
    typeof baseline === 'number' &&
    baseline > 0
      ? 100 * (baseline - mae) / baseline
      : null

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <Metric
          label="Selected model"
          value={result.model ?? '—'}
        />

        <Metric
          label="Historical periods"
          value={formatNumber(
            result.historical_periods
          )}
        />

        <Metric
          label="Validation MAE"
          value={formatNumber(mae)}
          detail="Lower is better"
        />

        <Metric
          label="Baseline improvement"
          value={
            improvement !== null
              ? `${formatNumber(improvement, 2)}%`
              : '—'
          }
        />

      </div>

      <ChartPanel
        title={`${friendlyName(
          result.value_column ?? 'Value'
        )} forecast`}
        data={data}
        height={440}
        layout={{
          hovermode: 'x unified',

          xaxis: {
            type: 'date',
            gridcolor: '#ffffff09',
          },

          yaxis: {
            title: {
              text: friendlyName(
                result.value_column ?? 'Value'
              ),
            },
            gridcolor: '#ffffff09',
          },
        }}
      />

      <Notice>
        The shaded area is an approximate
        holdout-error band, not a calibrated
        confidence or prediction interval.
        Negative estimates may be unsuitable
        for non-negative business measures.
      </Notice>

      {!!validation?.candidate_models?.length && (
        <ChartPanel
          title="Forecast model comparison — MAE"
          height={300}
          data={[
            {
              type: 'bar',
              orientation: 'h',

              y: validation.candidate_models.map(
                (item) => item.model
              ),

              x: validation.candidate_models.map(
                (item) => item.mae
              ),

              marker: {
                color:
                  validation.candidate_models.map(
                    (item) =>
                      item.model === result.model
                        ? COLORS.purple
                        : '#52525b'
                  ),
              },
            },
          ]}
          layout={{
            margin: {
              l: 165,
              r: 25,
              t: 15,
              b: 45,
            },

            yaxis: {
              autorange: 'reversed',
              automargin: true,
            },
          }}
        />
      )}

      <section className={PANEL_CLASS}>

        <h3 className="mb-4 text-sm font-semibold text-white">
          Forecast values
        </h3>

        <ResultTable
          headers={[
            'Period',
            'Prediction',
            'Lower estimate',
            'Upper estimate',
          ]}
          rows={forecast.map((point) => [
            point.date.slice(0, 10),
            point.prediction,
            point.lower_estimate,
            point.upper_estimate,
          ])}
        />

        <p className="mt-4 text-xs text-slate-500">
          Excluded observations: {
            formatNumber(result.excluded_rows)
          }
        </p>

      </section>

    </div>
  )
}


// --------------------------------------------------
// ANOMALY RESULTS
// --------------------------------------------------

function AnomalyResults({
  result,
}: {
  result: AnalysisResult
}) {
  const distribution =
    result.distribution ?? []

  const anomalies =
    result.anomalies ?? []

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <Metric
          label="Valid observations"
          value={formatNumber(
            result.valid_records
          )}
        />

        <Metric
          label="Potential anomalies"
          value={formatNumber(
            result.anomaly_count
          )}
        />

        <Metric
          label="Anomaly percentage"
          value={`${
            formatNumber(
              result.anomaly_percentage,
              2,
            )
          }%`}
        />

        <Metric
          label="Missing observations"
          value={formatNumber(
            result.missing_records
          )}
        />

      </div>

      <ChartPanel
        title={`${friendlyName(
          result.column ?? 'Value'
        )} distribution`}
        data={[
          {
            type: 'bar',

            x: distribution.map(
              (point) =>
                (point.lower + point.upper) / 2
            ),

            y: distribution.map(
              (point) => point.count
            ),

            width: distribution.map(
              (point) =>
                point.upper - point.lower
            ),

            marker: {
              color: COLORS.purple,
            },

            name: 'Observations',
          },
        ]}
        layout={{
          shapes: [
            ...(
              typeof result.lower_bound === 'number'
                ? [{
                    type: 'line' as const,
                    x0: result.lower_bound,
                    x1: result.lower_bound,
                    y0: 0,
                    y1: 1,
                    yref: 'paper' as const,
                    line: {
                      color: COLORS.red,
                      dash: 'dash' as const,
                      width: 2,
                    },
                  }]
                : []
            ),
            ...(
              typeof result.upper_bound === 'number'
                ? [{
                    type: 'line' as const,
                    x0: result.upper_bound,
                    x1: result.upper_bound,
                    y0: 0,
                    y1: 1,
                    yref: 'paper' as const,
                    line: {
                      color: COLORS.red,
                      dash: 'dash' as const,
                      width: 2,
                    },
                  }]
                : []
            ),
          ],

          bargap: 0.04,
        }}
      />

      <div className="grid gap-3 sm:grid-cols-2">

        <Metric
          label="Lower detection threshold"
          value={formatNumber(
            result.lower_bound
          )}
        />

        <Metric
          label="Upper detection threshold"
          value={formatNumber(
            result.upper_bound
          )}
        />

      </div>

      {!!anomalies.length && (
        <ChartPanel
          title="Flagged observations"
          data={[
            {
              type: 'scatter',
              mode: 'markers',

              x: anomalies.map(
                (item) => item.row_number
              ),

              y: anomalies.map(
                (item) => item.value
              ),

              marker: {
                size: 8,

                color: anomalies.map(
                  (item) =>
                    item.direction === 'high'
                      ? COLORS.red
                      : COLORS.blue
                ),
              },

              name: 'Potential anomalies',
            },
          ]}
          layout={{
            xaxis: {
              title: {
                text: 'Cleaned dataset row number',
              },
            },

            yaxis: {
              title: {
                text: result.column ?? 'Value',
              },
            },
          }}
        />
      )}

      <section className={PANEL_CLASS}>

        <h3 className="mb-4 text-sm font-semibold text-white">
          Flagged records
        </h3>

        {anomalies.length ? (
          <ResultTable
            headers={[
              'Row',
              'Value',
              'Anomaly score',
              'Direction',
            ]}
            rows={anomalies.map((item) => [
              item.row_number,
              item.value,
              item.anomaly_score,
              item.direction,
            ])}
          />
        ) : (
          <p className="text-sm text-slate-400">
            No anomalies were detected at
            the selected threshold.
          </p>
        )}

        {result.truncated && (
          <p className="mt-4 text-xs text-amber-300">
            Showing the 200 highest-ranked
            flagged observations.
          </p>
        )}

      </section>

    </div>
  )
}


// --------------------------------------------------
// CORRELATION RESULTS
// --------------------------------------------------

function CorrelationResults({
  result,
}: {
  result: AnalysisResult
}) {
  const columns = result.columns ?? []

  const relationships =
    result.relationships ?? []

  const strongest = relationships[0]

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-3">

        <Metric
          label="Correlation method"
          value={friendlyName(
            result.method ?? '—'
          )}
        />

        <Metric
          label="Variables analyzed"
          value={formatNumber(columns.length)}
        />

        <Metric
          label="Strongest observed relationship"
          value={formatNumber(
            strongest?.correlation
          )}
          detail={
            strongest
              ? `${strongest.variable_1} / ${strongest.variable_2}`
              : 'No valid pair'
          }
        />

      </div>

      <ChartPanel
        title="Correlation heatmap"
        height={Math.max(
          400,
          Math.min(900, columns.length * 35 + 160),
        )}
        data={[
          {
            type: 'heatmap',
            x: columns,
            y: columns,
            z: result.matrix ?? [],
            customdata: result.sample_counts,
            zmin: -1,
            zmax: 1,

            colorscale: [
              [0, '#e11d48'],
              [0.5, '#18181b'],
              [1, '#10b981'],
            ],

            hovertemplate:
              '%{x} / %{y}' +
              '<br>Correlation: %{z:.4f}' +
              '<br>Paired records: %{customdata}' +
              '<extra></extra>',

            colorbar: {
              title: {
                text: 'Correlation',
              },
            },
          },
        ]}
        layout={{
          margin: {
            l: 130,
            r: 45,
            t: 20,
            b: 120,
          },

          xaxis: {
            tickangle: -45,
            automargin: true,
          },

          yaxis: {
            autorange: 'reversed',
            automargin: true,
          },
        }}
      />

      <section className={PANEL_CLASS}>

        <h3 className="mb-4 text-sm font-semibold text-white">
          Strongest observed relationships
        </h3>

        <ResultTable
          headers={[
            'Variable 1',
            'Variable 2',
            'Correlation',
            'Direction',
            'Strength',
            'Paired records',
          ]}
          rows={relationships.map((item) => [
            item.variable_1,
            item.variable_2,
            item.correlation,
            item.direction,
            item.strength,
            item.sample_size,
          ])}
        />

      </section>

      <Notice>
        Correlation does not establish causation.
        Derived columns can have strong
        mathematical relationships without
        providing independent predictive information.
      </Notice>

    </div>
  )
}


// --------------------------------------------------
// MACHINE LEARNING RESULTS
// --------------------------------------------------

function ModelResults({
  result,
}: {
  result: AnalysisResult
}) {
  const metrics =
    result.validation?.metrics ?? {}

  const importance =
    result.feature_importance ?? []

  const examples =
    result.prediction_examples ?? []

  const regression =
    result.task === 'regression'

  const actualMetric = regression
    ? metrics.mae
    : metrics.accuracy

  const baselineMetric = regression
    ? metrics.baseline_mae
    : metrics.baseline_accuracy

  const comparable =
    typeof actualMetric === 'number' &&
    typeof baselineMetric === 'number'

  const beatsBaseline =
    comparable &&
    (
      regression
        ? actualMetric < baselineMetric
        : actualMetric > baselineMetric
    )

  const numericExamples = examples.filter(
    (item) =>
      typeof item.actual === 'number' &&
      typeof item.predicted === 'number'
  )

  const allValues = numericExamples.flatMap(
    (item) => [
      Number(item.actual),
      Number(item.predicted),
    ]
  )

  const minimum = allValues.length
    ? Math.min(...allValues)
    : 0

  const maximum = allValues.length
    ? Math.max(...allValues)
    : 1

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <Metric
          label="Trained model"
          value={friendlyName(
            result.model ?? '—'
          )}
        />

        <Metric
          label="Training records"
          value={formatNumber(
            result.training_records
          )}
        />

        <Metric
          label="Testing records"
          value={formatNumber(
            result.testing_records
          )}
        />

        <Metric
          label="Validation strategy"
          value={friendlyName(
            result.validation?.method ?? '—'
          )}
        />

      </div>

      {comparable && (
        beatsBaseline ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-4 text-sm leading-6 text-emerald-300">

            <CheckCircle2
              size={19}
              className="mt-0.5 shrink-0"
            />

            The model outperformed its baseline
            on the selected test partition.
            Further validation is required
            before operational use.

          </div>
        ) : (
          <Notice>
            The model did not outperform its
            baseline on the selected test partition.
            Do not treat this model as a useful
            predictor without further investigation.
          </Notice>
        )
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        {Object.entries(metrics).map(
          ([key, value]) => (
            <Metric
              key={key}
              label={friendlyName(key)}
              value={formatMetric(key, value)}
            />
          )
        )}

      </div>

      {result.sampled && (
        <Notice>
          Model training used a capped subset
          of the eligible records.
          Eligible records: {
            formatNumber(result.eligible_records)
          }.
        </Notice>
      )}

      {comparable && (
        <ChartPanel
          title={
            regression
              ? 'Model comparison — MAE (lower is better)'
              : 'Model comparison — accuracy'
          }
          height={280}
          data={[
            {
              type: 'bar',
              orientation: 'h',

              y: [
                'Baseline',
                'Random Forest',
              ],

              x: [
                regression
                  ? baselineMetric
                  : baselineMetric * 100,

                regression
                  ? actualMetric
                  : actualMetric * 100,
              ],

              marker: {
                color: [
                  '#52525b',
                  beatsBaseline
                    ? COLORS.green
                    : COLORS.amber,
                ],
              },
            },
          ]}
          layout={{
            margin: {
              l: 115,
              r: 30,
              t: 15,
              b: 45,
            },

            xaxis: regression
              ? { rangemode: 'tozero' }
              : {
                  range: [0, 100],
                  ticksuffix: '%',
                },
          }}
        />
      )}

      {!!importance.length && (
        <ChartPanel
          title="Feature importance"
          height={Math.max(
            300,
            importance.length * 32 + 90,
          )}
          data={[
            {
              type: 'bar',
              orientation: 'h',

              x: importance.map(
                (item) =>
                  item.importance_percentage
              ),

              y: importance.map(
                (item) => item.feature
              ),

              marker: {
                color: COLORS.purple,
              },
            },
          ]}
          layout={{
            margin: {
              l: 140,
              r: 30,
              t: 20,
              b: 50,
            },

            xaxis: {
              ticksuffix: '%',
              rangemode: 'tozero',
            },

            yaxis: {
              autorange: 'reversed',
              automargin: true,
            },
          }}
        />
      )}

      {regression && !!numericExamples.length && (
        <ChartPanel
          title="Actual versus predicted values"
          data={[
            {
              type: 'scatter',
              mode: 'markers',
              name: 'Test examples',

              x: numericExamples.map(
                (item) => Number(item.actual)
              ),

              y: numericExamples.map(
                (item) => Number(item.predicted)
              ),

              marker: {
                color: COLORS.purple,
                size: 8,
                opacity: 0.75,
              },
            },
            {
              type: 'scatter',
              mode: 'lines',
              name: 'Perfect prediction',

              x: [minimum, maximum],
              y: [minimum, maximum],

              line: {
                color: COLORS.green,
                dash: 'dash',
              },
            },
          ]}
          layout={{
            xaxis: {
              title: {
                text: 'Actual value',
              },
            },

            yaxis: {
              title: {
                text: 'Predicted value',
              },
              scaleanchor: 'x',
              scaleratio: 1,
            },
          }}
        />
      )}

      <section className={PANEL_CLASS}>

        <h3 className="mb-4 text-sm font-semibold text-white">
          Held-out prediction examples
        </h3>

        <ResultTable
          headers={[
            'Actual',
            'Predicted',
          ]}
          rows={examples.map((item) => [
            item.actual,
            item.predicted,
          ])}
        />

        <p className="mt-4 text-xs text-slate-500">
          Up to 100 held-out examples.
          The model is not saved for deployment.
        </p>

      </section>

    </div>
  )
}


// --------------------------------------------------
// MAIN PREDICTIVE WORKSPACE
// --------------------------------------------------

export default function Predictive({
  activeDataset,
  onOpenDataHub,
}: PredictiveProps) {
  const datasetId =
    activeDataset?.dataset_id

  const [mode, setMode] =
    useState<Mode>('forecast')

  const [capabilities, setCapabilities] =
    useState<Capabilities | null>(null)

  const [loadedDatasetId, setLoadedDatasetId] =
    useState<string | undefined>()

  const [loading, setLoading] =
    useState(false)

  const [running, setRunning] =
    useState(false)

  const [error, setError] =
    useState('')

  const [capabilityError, setCapabilityError] =
    useState('')

  const [refreshKey, setRefreshKey] =
    useState(0)

  const [result, setResult] =
    useState<AnalysisResult | null>(null)

  const [dateColumn, setDateColumn] =
    useState('')

  const [valueColumn, setValueColumn] =
    useState('')

  const [frequency, setFrequency] =
    useState('monthly')

  const [aggregation, setAggregation] =
    useState('sum')

  const [periods, setPeriods] =
    useState(12)

  const [anomalyMethod, setAnomalyMethod] =
    useState('iqr')

  const [sensitivity, setSensitivity] =
    useState(1.5)

  const [correlationMethod, setCorrelationMethod] =
    useState('pearson')

  const [correlationColumns, setCorrelationColumns] =
    useState<string[]>([])

  const [target, setTarget] =
    useState('')

  const [features, setFeatures] =
    useState<string[]>([])

  const [task, setTask] =
    useState('auto')

  const [splitStrategy, setSplitStrategy] =
    useState('random')

  const [elapsed, setElapsed] =
    useState(0)

  const requestRef =
    useRef<AbortController | null>(null)

  const runningRef =
    useRef(false)

  // Retrieve dataset-specific capabilities.

  useEffect(() => {
    const controller = new AbortController()

    requestRef.current?.abort()
    requestRef.current = null
    runningRef.current = false

    setRunning(false)
    setResult(null)
    setCapabilities(null)
    setLoadedDatasetId(undefined)
    setError('')
    setCapabilityError('')

    if (!datasetId) {
      setLoading(false)
      return
    }

    setLoading(true)

    requestJSON(
      `/api/datasets/${encodeURIComponent(
        datasetId
      )}/predictive/capabilities`,
      controller.signal,
    )
      .then((data: Capabilities) => {
        if (controller.signal.aborted) return

        if (
          !Array.isArray(data.numeric_columns) ||
          !Array.isArray(data.date_columns) ||
          !Array.isArray(data.categorical_columns)
        ) {
          throw new Error(
            'Invalid predictive capabilities response.'
          )
        }

        setCapabilities(data)
        setLoadedDatasetId(datasetId)

        setDateColumn(
          data.date_columns[0] ?? ''
        )

        setValueColumn(
          data.numeric_columns[0] ?? ''
        )

        setCorrelationColumns(
          data.numeric_columns.slice(0, 10)
        )

        setTarget('')

        setFeatures([])

        const firstAvailable = MODES.find(
          (item) =>
            data.available_analyses[
              item.capability
            ]
        )

        if (firstAvailable) {
          setMode(firstAvailable.id)
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setCapabilityError(
            requestError instanceof Error
              ? requestError.message
              : 'Unable to load predictive capabilities.'
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      })

    return () => {
      controller.abort()
      requestRef.current?.abort()
      requestRef.current = null
      runningRef.current = false
    }
  }, [datasetId, refreshKey])

  // Display elapsed processing time.

  useEffect(() => {
    if (!running) return

    const start = Date.now()

    setElapsed(0)

    const interval = window.setInterval(
      () => {
        setElapsed(
          Math.floor(
            (Date.now() - start) / 1000
          )
        )
      },
      1000,
    )

    return () =>
      window.clearInterval(interval)
  }, [running])

  const currentCapabilities =
    loadedDatasetId === datasetId
      ? capabilities
      : null

  const numericColumns =
    currentCapabilities?.numeric_columns ?? []

  const dateColumns =
    currentCapabilities?.date_columns ?? []

  const modelColumns = [
    ...numericColumns,
    ...(
      currentCapabilities
        ?.categorical_columns ?? []
    ),
  ]

  const activeMode = MODES.find(
    (item) => item.id === mode
  )

  const modeAvailable =
    activeMode &&
    currentCapabilities?.available_analyses[
      activeMode.capability
    ]

  const currentResult =
    result?.dataset_id === datasetId
      ? result
      : null

  function changeMode(nextMode: Mode) {
    if (runningRef.current) return

    setMode(nextMode)
    setResult(null)
    setError('')
  }

  function toggleColumn(
    column: string,
    selected: string[],
    setter: (values: string[]) => void,
    limit: number,
  ) {
    if (selected.includes(column)) {
      setter(
        selected.filter(
          (item) => item !== column
        )
      )
    } else if (selected.length < limit) {
      setter([...selected, column])
    }
  }

  async function runAnalysis() {
    if (
      !datasetId ||
      !currentCapabilities ||
      !modeAvailable ||
      runningRef.current
    ) {
      return
    }

    setError('')
    setResult(null)

    let payload: Record<string, unknown>

    if (mode === 'forecast') {
      if (
        !dateColumn ||
        !valueColumn ||
        !Number.isInteger(periods) ||
        periods < 1 ||
        periods > 90
      ) {
        setError(
          'Select valid columns and 1 to 90 forecast periods.'
        )

        return
      }

      payload = {
        date_column: dateColumn,
        value_column: valueColumn,
        frequency,
        aggregation,
        periods,
      }
    } else if (mode === 'anomalies') {
      if (!valueColumn) {
        setError('Select a numeric variable.')
        return
      }

      payload = {
        column: valueColumn,
        method: anomalyMethod,
        sensitivity,
      }
    } else if (mode === 'correlation') {
      if (correlationColumns.length < 2) {
        setError(
          'Select at least two numeric variables.'
        )

        return
      }

      payload = {
        columns: correlationColumns,
        method: correlationMethod,
      }
    } else {
      if (!target || !features.length) {
        setError(
          'Select a target and at least one feature.'
        )

        return
      }

      if (
        splitStrategy === 'chronological' &&
        !dateColumn
      ) {
        setError(
          'Select a chronological validation date.'
        )

        return
      }

      payload = {
        target,
        features,
        task,
        split_strategy: splitStrategy,

        date_column:
          splitStrategy === 'chronological'
            ? dateColumn
            : null,
      }
    }

    const controller = new AbortController()

    requestRef.current = controller
    runningRef.current = true

    setRunning(true)

    try {
      const data: AnalysisResult =
        await requestJSON(
          `/api/datasets/${encodeURIComponent(
            datasetId
          )}/predictive/${mode}`,
          controller.signal,
          payload,
        )

      if (controller.signal.aborted) return

      if (
        data.status !== 'success' ||
        data.dataset_id !== datasetId
      ) {
        throw new Error(
          'Invalid predictive analysis response.'
        )
      }

      setResult(data)

    } catch (requestError) {
      if (!controller.signal.aborted) {
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Unable to complete the analysis.'
        )
      }
    } finally {
      if (
        requestRef.current === controller
      ) {
        requestRef.current = null
        runningRef.current = false
        setRunning(false)
      }
    }
  }

  if (!activeDataset) {
    return (
      <section className="flex min-h-[70vh] flex-col items-center justify-center gap-5 p-8 text-center">

        <div className="rounded-3xl border border-violet-500/20 bg-violet-500/10 p-6">

          <BrainCircuit
            size={44}
            className="text-violet-400"
          />

        </div>

        <h1 className="text-2xl font-semibold text-white">
          Predictive Intelligence
        </h1>

        <p className="max-w-md text-sm leading-7 text-slate-400">
          Select a dataset to unlock forecasting,
          anomaly detection, correlation analysis
          and machine-learning capabilities.
        </p>

        <button
          onClick={onOpenDataHub}
          className="rounded-xl bg-violet-600 px-5 py-3 text-sm text-white hover:bg-violet-500"
        >
          Open Data Hub
        </button>

      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-[1600px] space-y-6 p-4 md:p-7">

      {/* HEADER */}

      <header className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-violet-400">

            <BrainCircuit size={15} />

            Advanced Intelligence

          </div>

          <h1 className="text-3xl font-semibold text-white">
            Predictive Intelligence
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Explore future estimates, statistical
            patterns and machine-learning models.
          </p>

        </div>

        <button
          disabled={running || loading}
          onClick={() =>
            setRefreshKey((value) => value + 1)
          }
          className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-xs text-slate-300 disabled:opacity-40"
        >

          <RefreshCw
            size={15}
            className={
              loading ? 'animate-spin' : ''
            }
          />

          Refresh capabilities

        </button>

      </header>

      {/* ACTIVE DATASET */}

      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-violet-500/15 bg-violet-500/5 p-4">

        <Database
          size={22}
          className="text-violet-400"
        />

        <div className="min-w-0 flex-1">

          <p className="break-all text-sm font-medium text-white">
            {activeDataset.filename}
          </p>

          <p className="mt-1 text-xs text-slate-400">
            {formatNumber(activeDataset.rows)}
            {' records · '}
            {activeDataset.columns}
            {' columns · '}
            {activeDataset.domain}
          </p>

        </div>

        <span className="text-xs text-emerald-400">
          Cleaned dataset
        </span>

      </div>

      {loading && (
        <div className="flex items-center gap-3 p-5 text-sm text-slate-400">

          <LoaderCircle
            size={20}
            className="animate-spin"
          />

          Detecting predictive capabilities...

        </div>
      )}

      {capabilityError && (
        <Notice>
          {capabilityError}

          <button
            onClick={onOpenDataHub}
            className="ml-3 text-violet-300 underline"
          >
            Open Data Hub
          </button>
        </Notice>
      )}

      {currentCapabilities && (
        <>
          {/* ANALYSIS MODES */}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

            {MODES.map((item) => {
              const available =
                currentCapabilities
                  .available_analyses[
                    item.capability
                  ]

              return (
                <button
                  key={item.id}
                  disabled={
                    !available || running
                  }
                  onClick={() =>
                    changeMode(item.id)
                  }
                  className={`rounded-2xl border p-5 text-left transition-colors disabled:opacity-40 ${
                    mode === item.id
                      ? 'border-violet-500/50 bg-violet-500/10'
                      : 'border-white/10 bg-[#13141c] hover:border-violet-500/30'
                  }`}
                >

                  <item.icon
                    size={24}
                    className="text-violet-400"
                  />

                  <h2 className="mt-4 text-sm font-semibold text-white">
                    {item.title}
                  </h2>

                  <p className="mt-2 text-xs leading-5 text-slate-400">
                    {item.description}
                  </p>

                  <p className={`mt-3 text-[11px] ${
                    available
                      ? 'text-emerald-400'
                      : 'text-slate-500'
                  }`}>
                    {available
                      ? 'Available to configure'
                      : 'Insufficient suitable data'}
                  </p>

                </button>
              )
            })}

          </div>

          {/* ANALYSIS CONFIGURATION */}

          <section className={PANEL_CLASS}>

            <h2 className="mb-5 flex items-center gap-2 text-base font-semibold text-white">

              <Settings2
                size={19}
                className="text-violet-400"
              />

              {activeMode?.title} Configuration

            </h2>

            <fieldset
              disabled={running}
              className="space-y-5 disabled:opacity-60"
            >

              {/* FORECAST SETTINGS */}

              {mode === 'forecast' && (
                <>
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">

                    <Field label="Date column">
                      <select
                        className={INPUT_CLASS}
                        value={dateColumn}
                        onChange={(event) =>
                          setDateColumn(
                            event.target.value
                          )
                        }
                      >
                        <option value="">
                          Select date
                        </option>

                        {dateColumns.map(
                          (column) => (
                            <option
                              key={column}
                              value={column}
                            >
                              {column}
                            </option>
                          )
                        )}
                      </select>
                    </Field>

                    <Field label="Numeric measure">
                      <select
                        className={INPUT_CLASS}
                        value={valueColumn}
                        onChange={(event) =>
                          setValueColumn(
                            event.target.value
                          )
                        }
                      >
                        <option value="">
                          Select measure
                        </option>

                        {numericColumns.map(
                          (column) => (
                            <option
                              key={column}
                              value={column}
                            >
                              {column}
                            </option>
                          )
                        )}
                      </select>
                    </Field>

                    <Field label="Frequency">
                      <select
                        className={INPUT_CLASS}
                        value={frequency}
                        onChange={(event) =>
                          setFrequency(
                            event.target.value
                          )
                        }
                      >
                        <option value="daily">
                          Daily
                        </option>

                        <option value="weekly">
                          Weekly
                        </option>

                        <option value="monthly">
                          Monthly
                        </option>
                      </select>
                    </Field>

                    <Field label="Aggregation">
                      <select
                        className={INPUT_CLASS}
                        value={aggregation}
                        onChange={(event) =>
                          setAggregation(
                            event.target.value
                          )
                        }
                      >
                        <option value="sum">
                          Sum
                        </option>

                        <option value="mean">
                          Average
                        </option>
                      </select>
                    </Field>

                    <Field label="Future periods (1–90)">
                      <input
                        className={INPUT_CLASS}
                        type="number"
                        min={1}
                        max={90}
                        value={periods}
                        onChange={(event) =>
                          setPeriods(
                            Number(event.target.value)
                          )
                        }
                      />
                    </Field>

                  </div>

                  <Notice>
                    At least 12 complete historical
                    periods are required. Use Sum
                    only for additive measures and
                    Average for non-additive measures
                    such as unit prices or salaries.
                    Review partial reporting periods
                    before forecasting.
                  </Notice>
                </>
              )}

              {/* ANOMALY SETTINGS */}

              {mode === 'anomalies' && (
                <div className="grid gap-4 md:grid-cols-3">

                  <Field label="Numeric variable">
                    <select
                      className={INPUT_CLASS}
                      value={valueColumn}
                      onChange={(event) =>
                        setValueColumn(
                          event.target.value
                        )
                      }
                    >
                      <option value="">
                        Select variable
                      </option>

                      {numericColumns.map(
                        (column) => (
                          <option
                            key={column}
                            value={column}
                          >
                            {column}
                          </option>
                        )
                      )}
                    </select>
                  </Field>

                  <Field label="Detection method">
                    <select
                      className={INPUT_CLASS}
                      value={anomalyMethod}
                      onChange={(event) => {
                        const next =
                          event.target.value

                        setAnomalyMethod(next)

                        setSensitivity(
                          next === 'iqr'
                            ? 1.5
                            : 3.5
                        )
                      }}
                    >
                      <option value="iqr">
                        Interquartile range
                      </option>

                      <option value="modified_zscore">
                        Modified Z-score
                      </option>
                    </select>
                  </Field>

                  <Field label={`Threshold: ${sensitivity}`}>
                    <input
                      className="mt-4 w-full accent-violet-500"
                      type="range"
                      min={
                        anomalyMethod === 'iqr'
                          ? 0.5
                          : 2
                      }
                      max={
                        anomalyMethod === 'iqr'
                          ? 5
                          : 6
                      }
                      step={0.1}
                      value={sensitivity}
                      onChange={(event) =>
                        setSensitivity(
                          Number(event.target.value)
                        )
                      }
                    />

                    <p className="text-[11px] text-slate-500">
                      Lower thresholds generally
                      flag more observations.
                    </p>
                  </Field>

                </div>
              )}

              {/* CORRELATION SETTINGS */}

              {mode === 'correlation' && (
                <>
                  <Field label="Correlation method">
                    <select
                      className={INPUT_CLASS}
                      value={correlationMethod}
                      onChange={(event) =>
                        setCorrelationMethod(
                          event.target.value
                        )
                      }
                    >
                      <option value="pearson">
                        Pearson — linear
                      </option>

                      <option value="spearman">
                        Spearman — rank-based
                      </option>
                    </select>
                  </Field>

                  <div>

                    <div className="mb-3 flex items-center justify-between gap-3">

                      <p className="text-xs text-slate-400">
                        Numeric variables ({
                          correlationColumns.length
                        }/30)
                      </p>

                      <button
                        onClick={() =>
                          setCorrelationColumns(
                            numericColumns.slice(
                              0, 30
                            )
                          )
                        }
                        className="text-xs text-violet-400"
                      >
                        Select available
                      </button>

                    </div>

                    <div className="grid max-h-64 gap-2 overflow-auto sm:grid-cols-2 lg:grid-cols-3">

                      {numericColumns.map(
                        (column) => (
                          <label
                            key={column}
                            className="flex items-center gap-3 rounded-lg border border-white/5 p-3 text-xs text-slate-300"
                          >

                            <input
                              type="checkbox"
                              className="accent-violet-500"
                              checked={
                                correlationColumns
                                  .includes(column)
                              }
                              onChange={() =>
                                toggleColumn(
                                  column,
                                  correlationColumns,
                                  setCorrelationColumns,
                                  30,
                                )
                              }
                            />

                            {column}

                          </label>
                        )
                      )}

                    </div>

                  </div>
                </>
              )}

              {/* MACHINE LEARNING SETTINGS */}

              {mode === 'train' && (
                <>
                  <div className="grid gap-4 md:grid-cols-3">

                    <Field label="Prediction target">
                      <select
                        className={INPUT_CLASS}
                        value={target}
                        onChange={(event) => {
                          const next =
                            event.target.value

                          setTarget(next)

                          setFeatures(
                            (previous) =>
                              previous.filter(
                                (item) =>
                                  item !== next
                              )
                          )
                        }}
                      >
                        <option value="">
                          Select target
                        </option>

                        {modelColumns.map(
                          (column) => (
                            <option
                              key={column}
                              value={column}
                            >
                              {column}
                            </option>
                          )
                        )}
                      </select>
                    </Field>

                    <Field label="Machine-learning task">
                      <select
                        className={INPUT_CLASS}
                        value={task}
                        onChange={(event) =>
                          setTask(
                            event.target.value
                          )
                        }
                      >
                        <option value="auto">
                          Automatic
                        </option>

                        <option value="regression">
                          Regression
                        </option>

                        <option value="classification">
                          Classification
                        </option>
                      </select>
                    </Field>

                    <Field label="Validation strategy">
                      <select
                        className={INPUT_CLASS}
                        value={splitStrategy}
                        onChange={(event) =>
                          setSplitStrategy(
                            event.target.value
                          )
                        }
                      >
                        <option value="random">
                          Random holdout
                        </option>

                        <option
                          value="chronological"
                          disabled={!dateColumns.length}
                        >
                          Chronological holdout
                        </option>
                      </select>
                    </Field>

                    {splitStrategy === 'chronological' && (
                      <Field label="Validation date">
                        <select
                          className={INPUT_CLASS}
                          value={dateColumn}
                          onChange={(event) =>
                            setDateColumn(
                              event.target.value
                            )
                          }
                        >
                          {dateColumns.map(
                            (column) => (
                              <option
                                key={column}
                                value={column}
                              >
                                {column}
                              </option>
                            )
                          )}
                        </select>
                      </Field>
                    )}

                  </div>

                  <div>

                    <p className="mb-3 text-xs text-slate-400">
                      Input features ({
                        features.length
                      }/20)
                    </p>

                    <div className="grid max-h-64 gap-2 overflow-auto sm:grid-cols-2 lg:grid-cols-3">

                      {modelColumns
                        .filter(
                          (column) =>
                            column !== target
                        )
                        .map((column) => (
                          <label
                            key={column}
                            className="flex items-center gap-3 rounded-lg border border-white/5 p-3 text-xs text-slate-300"
                          >

                            <input
                              type="checkbox"
                              className="accent-violet-500"
                              checked={
                                features.includes(
                                  column
                                )
                              }
                              onChange={() =>
                                toggleColumn(
                                  column,
                                  features,
                                  setFeatures,
                                  20,
                                )
                              }
                            />

                            {column}

                          </label>
                        ))}

                    </div>

                  </div>

                  <Notice>
                    Select features that would
                    genuinely be available when
                    making a future prediction.
                    Exclude variables derived from
                    the target and information
                    recorded after the outcome.
                    Models are exploratory and
                    are not suitable for high-stakes
                    individual decisions.
                  </Notice>
                </>
              )}

            </fieldset>

            {/* EXECUTION */}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/5 pt-5">

              <span className="flex items-center gap-2 text-xs text-slate-500">

                <ShieldCheck
                  size={16}
                  className="text-emerald-400"
                />

                Original dataset preserved

              </span>

              <button
                onClick={() =>
                  void runAnalysis()
                }
                disabled={
                  running || !modeAvailable
                }
                className="flex items-center gap-2 rounded-xl bg-violet-600 px-6 py-3 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
              >

                {running ? (
                  <LoaderCircle
                    size={17}
                    className="animate-spin"
                  />
                ) : (
                  <Play size={17} />
                )}

                {running
                  ? `Processing · ${elapsed}s`
                  : mode === 'train'
                    ? 'Train and evaluate model'
                    : 'Run analysis'}

              </button>

            </div>

          </section>

          {running && (
            <div className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-6">

              <div className="flex items-center gap-3 text-sm text-violet-300">

                <LoaderCircle
                  size={22}
                  className="animate-spin"
                />

                Eclipse is processing your analysis...

              </div>

              <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/5">

                <div className="h-full w-1/3 animate-pulse rounded-full bg-violet-500" />

              </div>

              <p className="mt-3 text-xs leading-6 text-slate-400">
                Processing time depends on dataset
                size and model complexity.
                This indicator does not represent
                a measured completion percentage.
              </p>

            </div>
          )}

          {error && (
            <div role="alert">
              <Notice>{error}</Notice>
            </div>
          )}

          {/* ANALYTICAL RESULTS */}

          {currentResult && (
            <section className="space-y-5">

              <header className="flex flex-wrap items-center justify-between gap-3">

                <div>

                  <h2 className="flex items-center gap-2 text-lg font-semibold text-white">

                    <BarChart3
                      size={20}
                      className="text-violet-400"
                    />

                    Analysis Results

                  </h2>

                  <p className="mt-1 text-xs text-slate-500">
                    Computed using the local
                    predictive intelligence engine
                  </p>

                </div>

                <button
                  onClick={() =>
                    downloadResult(currentResult)
                  }
                  className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-xs text-slate-300 hover:border-violet-500/30"
                >

                  <Download size={15} />

                  Export JSON

                </button>

              </header>

              {currentResult.analysis === 'forecasting' && (
                <ForecastResults
                  result={currentResult}
                />
              )}

              {currentResult.analysis === 'anomaly_detection' && (
                <AnomalyResults
                  result={currentResult}
                />
              )}

              {currentResult.analysis === 'correlation' && (
                <CorrelationResults
                  result={currentResult}
                />
              )}

              {currentResult.analysis === 'predictive_modelling' && (
                <ModelResults
                  result={currentResult}
                />
              )}

              {!!currentResult.warnings?.length && (
                <section className={PANEL_CLASS}>

                  <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">

                    <AlertTriangle
                      size={18}
                      className="text-amber-400"
                    />

                    Analytical Limitations

                  </h3>

                  <div className="space-y-3">

                    {currentResult.warnings.map(
                      (warning, index) => (
                        <p
                          key={index}
                          className="flex items-start gap-2 text-xs leading-6 text-slate-400"
                        >

                          <ArrowUpRight
                            size={14}
                            className="mt-1 shrink-0 text-amber-400"
                          />

                          {warning}

                        </p>
                      )
                    )}

                  </div>

                </section>
              )}

            </section>
          )}

          {!currentResult && !running && !error && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 p-12 text-center">

              <CalendarDays
                size={32}
                className="text-slate-600"
              />

              <p className="text-sm text-slate-400">
                Configure an analysis to generate results.
              </p>

            </div>
          )}

        </>
      )}

      <footer className="flex items-center gap-2 border-t border-white/5 py-4 text-xs text-slate-500">

        <ShieldCheck
          size={15}
          className="text-emerald-400"
        />

        Local processing · Exploratory predictions ·
        No automatic data modification

      </footer>

    </section>
  )
}
