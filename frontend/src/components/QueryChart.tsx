
import {
  lazy,
  Suspense,
  useMemo,
  useState,
} from 'react'

import {
  ChartNoAxesCombined,
  BarChart3,
  LineChart,
  PieChart,
  ScatterChart,
  Gauge,
  LoaderCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'

import type {
  Data,
  Layout,
  Config,
} from 'plotly.js'

import type { QueryResult } from '../api'

import {
  recommendCharts,
  formatKPIValue,
} from '../chartEngine'

import type {
  ChartRecommendation,
  ChartType,
} from '../chartEngine'


const Plot = lazy(() => import('./EclipsePlot'))


interface QueryChartProps {
  result: QueryResult
}


const palette = [
  '#8B5CF6',
  '#E11D48',
  '#10B981',
  '#38BDF8',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
  '#14B8A6',
  '#A3E635',
  '#FB923C',
]


const chartIcons = {
  bar: BarChart3,
  line: LineChart,
  pie: PieChart,
  donut: PieChart,
  scatter: ScatterChart,
  kpi: Gauge,
}


function friendlyLabel(value: string): string {

  return value
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b(\w+)(?:\s+\1\b)+/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()

}


function buildChartData(

  result: QueryResult,
  chart: ChartRecommendation

): Data[] {

  if (
    chart.xIndex === null ||
    chart.yIndex === null
  ) {
    return []
  }

  const xIndex = chart.xIndex
  const yIndex = chart.yIndex

  const rows = result.rows.filter(
    (row) =>
      row[xIndex] !== null &&
      row[xIndex] !== undefined &&
      typeof row[yIndex] === 'number' &&
      Number.isFinite(row[yIndex]) &&
      (
        chart.type !== 'scatter' ||
        (
          typeof row[xIndex] === 'number' &&
          Number.isFinite(row[xIndex])
        )
      )
  )

  const orderedRows = chart.type === 'line'

    ? [...rows].sort(
        (a, b) =>
          Date.parse(String(a[xIndex])) -
          Date.parse(String(b[xIndex]))
      )

    : rows

  const x = orderedRows.map(
    (row) => String(row[xIndex])
  )

  const y = orderedRows.map(
    (row) => Number(row[yIndex])
  )

  const metric = friendlyLabel(
    chart.yColumn ?? 'Value'
  )


  if (chart.type === 'bar') {

    return [{

      type: 'bar',

      x,
      y,

      name: metric,

      marker: {
        color: x.map(
          (_, index) =>
            palette[index % palette.length]
        ),
        opacity: 0.9,
      },

      hovertemplate:
        '%{x}<br>%{y:,.4~f}<extra></extra>',

    }]

  }


  if (chart.type === 'line') {

    return [{

      type: 'scatter',

      mode: 'lines+markers',

      x,
      y,

      name: metric,

      line: {
        color: '#8B5CF6',
        width: 3,
      },

      marker: {
        color: '#C4B5FD',
        size: 7,
      },

      hovertemplate:
        '%{x}<br>%{y:,.4~f}<extra></extra>',

    }]

  }


  if (chart.type === 'pie' || chart.type === 'donut') {

    return [{

      type: 'pie',

      labels: x,
      values: y,

      hole: chart.type === 'donut' ? 0.55 : 0,

      sort: false,

      textinfo: 'percent',

      marker: {
        colors: palette,
        line: {
          color: '#13141c',
          width: 2,
        },
      },

      hovertemplate:
        '%{label}<br>%{value:,.4~f}<br>%{percent}<extra></extra>',

    }]

  }


  if (chart.type === 'scatter') {

    return [{

      type: 'scatter',

      mode: 'markers',

      x: orderedRows.map(
        (row) => Number(row[xIndex])
      ),

      y,

      name: metric,

      marker: {
        color: '#8B5CF6',
        size: 9,
        opacity: 0.75,
        line: {
          color: '#C4B5FD',
          width: 1,
        },
      },

      hovertemplate:
        'X: %{x:,.4~f}<br>Y: %{y:,.4~f}<extra></extra>',

    }]

  }

  return []

}


function QueryChart({ result }: QueryChartProps) {

  const recommendations = useMemo(

    () => recommendCharts(result).filter(
      (chart) => chart.type !== 'table'
    ),

    [result]

  )


  const [selectedType, setSelectedType] =
    useState<ChartType | null>(null)

  const [expanded, setExpanded] =
    useState(true)


  const selected =

    recommendations.find(
      (chart) => chart.type === selectedType
    )

    ?? recommendations[0]


  const chartData = useMemo(

    () => selected
      ? buildChartData(result, selected)
      : [],

    [result, selected]

  )


  if (!selected) {
    return null
  }


  const isPie = (selected.type === 'pie' || selected.type === 'donut')

  const isKPI = selected.type === 'kpi'

  const omittedRows =

    (selected.type === 'pie' || selected.type === 'donut')

      ? result.rows.length -
        (
          chartData[0] &&
          'values' in chartData[0] &&
          Array.isArray(chartData[0].values)
            ? chartData[0].values.length
            : 0
        )

      : !isKPI

        ? result.rows.length -
          (
            chartData[0] &&
            'y' in chartData[0] &&
            Array.isArray(chartData[0].y)
              ? chartData[0].y.length
              : 0
          )

        : 0


  const layout: Partial<Layout> = {

    autosize: true,

    height: 380,

    paper_bgcolor: '#13141c',

    plot_bgcolor: '#13141c',

    font: {
      family: 'Inter, Arial, sans-serif',
      color: '#A1A1AA',
      size: 11,
    },

    margin: {
      l: 65,
      r: 25,
      t: 25,
      b: isPie ? 45 : 100,
    },

    showlegend: isPie,

    legend: {
      orientation: 'h',
      x: 0,
      y: -0.12,
      font: {
        size: 10,
      },
    },

    xaxis: {

      title: {
        text: friendlyLabel(
          selected.xColumn ?? ''
        ),
      },

      type:
        selected.type === 'line'
          ? 'date'
          : selected.type === 'scatter'
            ? 'linear'
            : 'category',

      gridcolor: '#252734',

      linecolor: '#303240',

      tickangle:
        selected.type === 'bar' ? -25 : 0,

      automargin: true,

      zeroline: false,

    },

    yaxis: {

      title: {
        text: friendlyLabel(
          selected.yColumn ?? ''
        ),
      },

      gridcolor: '#252734',

      linecolor: '#303240',

      automargin: true,

      rangemode:
        selected.type === 'bar'
          ? 'tozero'
          : 'normal',

      zerolinecolor: '#52525B',

      tickformat: '~s',

    },

    hoverlabel: {

      bgcolor: '#1b1c26',

      bordercolor: '#303240',

      font: {
        color: '#F4F4F5',
      },

    },

  }


  const config: Partial<Config> = {

    responsive: true,

    displaylogo: false,

    displayModeBar: true,

    scrollZoom: false,

    toImageButtonOptions: {

      format: 'png',

      filename: 'dataprism-ai-visualization',

      scale: 2,

    },

  }


  return (

    <section
      className="
        mt-4 min-w-0 overflow-hidden
        rounded-xl border border-[#252734]
        bg-[#13141c]
      "
    >

      {/* Visualization header */}

      <div
        className="
          flex items-center justify-between
          gap-3 p-4
        "
      >

        <div className="flex items-center gap-3">

          <div
            className="
              flex h-10 w-10 shrink-0
              items-center justify-center
              rounded-lg bg-violet-500/10
              text-violet-400
            "
          >

            <ChartNoAxesCombined size={20} />

          </div>

          <div>

            <h3 className="text-sm font-semibold text-zinc-100">

              Analytical Visualization

            </h3>

            <p className="mt-1 text-xs text-zinc-500">

              Automatically recommended chart

            </p>

          </div>

        </div>

        <button

          type="button"

          onClick={() =>
            setExpanded((current) => !current)
          }

          aria-expanded={expanded}

          aria-label={
            expanded
              ? 'Collapse visualization'
              : 'Expand visualization'
          }

          className="
            rounded-lg p-2 text-zinc-400
            hover:bg-white/5 hover:text-white
          "

        >

          {expanded
            ? <ChevronUp size={18} />
            : <ChevronDown size={18} />}

        </button>

      </div>


      {expanded && (

        <>

          {/* Chart selection */}

          <div
            className="
              flex flex-wrap gap-2
              border-y border-[#252734]
              px-4 py-3
            "
          >

            {recommendations.map((chart) => {

              if (chart.type === 'table') {
                return null
              }

              const Icon = chartIcons[chart.type]

              const active =
                chart.type === selected.type

              return (

                <button

                  key={chart.type}

                  type="button"

                  aria-pressed={active}

                  onClick={() =>
                    setSelectedType(chart.type)
                  }

                  className={`
                    flex items-center gap-2
                    rounded-lg border px-3 py-2
                    text-xs capitalize transition
                    ${
                      active
                        ? 'border-violet-500/40 bg-violet-500/10 text-violet-300'
                        : 'border-[#303240] text-zinc-400 hover:bg-white/5'
                    }
                  `}

                >

                  <Icon size={15} />

                  {chart.type === 'kpi'
                    ? 'KPI'
                    : chart.type}

                </button>

              )

            })}

          </div>


          <div className="px-4 pt-4">

            <h4 className="text-sm font-medium text-zinc-200">

              {selected.title}

            </h4>

          </div>


          {/* Single numerical result */}

          {isKPI ? (

            <div
              className="
                flex flex-col items-center
                justify-center gap-3 p-10
              "
            >

              <span className="text-sm text-zinc-400">

                {friendlyLabel(
                  selected.yColumn ?? 'Value'
                )}

              </span>

              <span
                className="
                  text-4xl font-semibold
                  tabular-nums text-violet-300
                "
              >

                {formatKPIValue(
                  result.rows[0][selected.yIndex!],
                  selected.yColumn ?? 'Value'
                )}

              </span>

            </div>

          ) : (

            <Suspense

              fallback={

                <div
                  className="
                    flex h-[380px] items-center
                    justify-center gap-3
                    text-sm text-zinc-400
                  "
                >

                  <LoaderCircle
                    size={20}
                    className="animate-spin"
                  />

                  Loading visualization...

                </div>

              }

            >

              <Plot

                data={chartData}

                layout={layout}

                config={config}

                useResizeHandler

                style={{
                  width: '100%',
                  height: '380px',
                }}

              />

            </Suspense>

          )}


          {/* Chart explanation */}

          <div
            className="
              space-y-2 border-t
              border-[#252734] p-4
              text-xs leading-relaxed
              text-zinc-500
            "
          >

            <p>{selected.reason}</p>

            <p>
              Visualization based on the returned
              analytical results.
            </p>

            {isPie && (

              <p className="text-amber-400">

                Shares represent the returned
                categories, not necessarily
                the entire dataset.

              </p>

            )}

            {omittedRows > 0 && (

              <p className="text-amber-400">

                {omittedRows} returned records
                were omitted from the chart
                because of missing or unsuitable
                values.

              </p>

            )}

            {result.truncated && (

              <p className="text-amber-400">

                The query result was truncated.
                This visualization may represent
                only part of the matching data.

              </p>

            )}

          </div>

        </>

      )}

    </section>

  )

}


export default QueryChart
