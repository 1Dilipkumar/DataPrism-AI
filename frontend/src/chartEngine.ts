
import type { QueryResult, DataValue } from './api'


export type ChartType =
  | 'bar'
  | 'line'
  | 'pie'
  | 'donut'
  | 'scatter'
  | 'kpi'
  | 'table'


export interface ChartRecommendation {

  type: ChartType
  title: string
  reason: string
  xColumn: string | null
  yColumn: string | null
  xIndex: number | null
  yIndex: number | null

}


type ColumnType =
  | 'numeric'
  | 'categorical'
  | 'date'
  | 'unknown'


interface ColumnProfile {

  name: string
  index: number
  type: ColumnType
  uniqueCount: number
  nonNegative: boolean
  positiveTotal: boolean
  complete: boolean
  identifier: boolean

}


function isNumeric(value: DataValue): boolean {

  return (
    typeof value === 'number' &&
    Number.isFinite(value)
  )

}


function isDate(value: DataValue): boolean {

  if (typeof value !== 'string') {
    return false
  }

  return (
    /^\d{4}-\d{2}(?:-\d{2})?(?:T.*)?$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  )

}


function friendlyLabel(column: string): string {

  return column
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b(\w+)(?:\s+\1\b)+/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()

}


function profileColumns(
  result: QueryResult
): ColumnProfile[] {

  return result.columns.map((name, index) => {

    const values = result.rows
      .map((row) => row[index])
      .filter(
        (value) =>
          value !== null &&
          value !== undefined
      )

    let type: ColumnType = 'unknown'

    if (values.length > 0) {

      if (values.every(isNumeric)) {
        type = 'numeric'
      }

      else if (values.every(isDate)) {
        type = 'date'
      }

      else if (
        values.every(
          (value) =>
            typeof value === 'string' ||
            typeof value === 'boolean'
        )
      ) {
        type = 'categorical'
      }

    }

    const normalizedName =
      friendlyLabel(name).toLowerCase()

    const identifier =
      /\b(id|identifier|email|phone|postal code|zip code)\b/
        .test(normalizedName)

    return {

      name,
      index,
      type,

      uniqueCount: new Set(values).size,

      complete:
        values.length === result.rows.length,

      identifier,

      nonNegative:
        type === 'numeric' &&
        values.every(
          (value) => Number(value) >= 0
        ),

      positiveTotal:
        type === 'numeric' &&
        values.reduce<number>(
          (total, value) =>
            total + Number(value),
          0
        ) > 0,

    }

  })

}


function recommendation(

  type: ChartType,
  title: string,
  reason: string,
  x: ColumnProfile | null = null,
  y: ColumnProfile | null = null

): ChartRecommendation {

  return {

    type,
    title,
    reason,

    xColumn: x?.name ?? null,
    yColumn: y?.name ?? null,

    xIndex: x?.index ?? null,
    yIndex: y?.index ?? null,

  }

}


export function recommendCharts(
  result: QueryResult
): ChartRecommendation[] {

  const recommendations: ChartRecommendation[] = []

  const table = recommendation(

    'table',
    'Data Table',
    'Display the original analytical results.'

  )

  if (
    result.rows.length === 0 ||
    result.columns.length === 0
  ) {
    return [table]
  }


  const profiles = profileColumns(result)

  const isRankingColumn = (column: ColumnProfile) =>
    /^(rank|ranking position)$/.test(
      friendlyLabel(column.name).toLowerCase()
    )

  const hasRankingColumn = profiles.some(isRankingColumn)

  const numericColumns = profiles.filter(
    (column) =>
      column.type === 'numeric' &&
      !column.identifier &&
      !isRankingColumn(column)
  )

  const categoryColumns = profiles.filter(
    (column) =>
      column.type === 'categorical' &&
      !column.identifier &&
      column.complete &&
      column.uniqueCount === result.rows.length
  )

  const dateColumns = profiles.filter(
    (column) =>
      column.type === 'date' &&
      column.complete &&
      column.uniqueCount === result.rows.length
  )


  // Single calculated result.

  if (
    result.rows.length === 1 &&
    numericColumns.length === 1 &&
    result.columns.length === 1
  ) {

    const metric = numericColumns[0]

    return [

      recommendation(
        'kpi',
        friendlyLabel(metric.name),
        'A single calculated numerical result.',
        null,
        metric
      ),

      table,

    ]

  }


  // Time-series analysis.

  if (
    result.rows.length >= 2 &&
    dateColumns.length > 0 &&
    numericColumns.length > 0
  ) {

    const date = dateColumns[0]
    const metric = numericColumns[0]

    recommendations.push(

      recommendation(

        'line',

        `${friendlyLabel(metric.name)} Over Time`,

        'Date-based results are suitable for trend visualization.',

        date,
        metric

      )

    )

  }


  // Categorical comparisons.

  if (
    result.rows.length >= 2 &&
    result.rows.length <= 50 &&
    categoryColumns.length > 0 &&
    numericColumns.length > 0
  ) {

    const category = categoryColumns[0]
    const metric = numericColumns[0]

    recommendations.push(

      recommendation(

        'bar',

        `${friendlyLabel(metric.name)} by ${friendlyLabel(category.name)}`,

        'Compare numerical values across distinct categories.',

        category,
        metric

      )

    )


    // Pie charts require evidence of an additive
    // metric, not merely positive numbers.

    const metricName =
      friendlyLabel(metric.name).toLowerCase()

    const additiveMetric =
      /^(sum\s*\(|total\s|count\s*\(|count$|count of\s|number of\s)|\bcount$/
        .test(metricName) &&
      !/\b(average|mean|rate|ratio|percentage|balance|distinct|unique|salary|income|inventory|price|score|attendance|tenure|age|discount)\b|%/
        .test(metricName)


    if (
      result.rows.length <= 10 &&
      !result.truncated &&
      !hasRankingColumn &&
      metric.complete &&
      metric.nonNegative &&
      metric.positiveTotal &&
      additiveMetric
    ) {

      recommendations.push(

        recommendation(

          'pie',

          `${friendlyLabel(metric.name)} — Returned Categories`,

          'Compare shares of the returned additive values.',

          category,
          metric

        )

      )

      recommendations.push(

        recommendation(

          'donut',

          `${friendlyLabel(metric.name)} — Returned Categories`,

          'Compare proportional contributions using a donut chart.',

          category,
          metric

        )

      )

    }

  }


  // Relationship between numerical measures.

  if (
    result.rows.length >= 3 &&
    numericColumns.length >= 2
  ) {

    const x = numericColumns[0]
    const y = numericColumns[1]

    recommendations.push(

      recommendation(

        'scatter',

        `${friendlyLabel(y.name)} vs ${friendlyLabel(x.name)}`,

        'Explore the relationship between two numerical measures.',

        x,
        y

      )

    )

  }


  recommendations.push(table)

  return recommendations

}


export function formatKPIValue(
  value: DataValue,
  column: string
): string {

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return 'Not available'
  }

  const label = friendlyLabel(column).toLowerCase()

  const isPercentage =
    label.includes('%') ||
    /\b(?:percentage|percent|pct)\b/.test(label)

  const formatted = value.toLocaleString(
    'en-US',
    { maximumFractionDigits: 4 }
  )

  return formatted + (isPercentage ? '%' : '')
}
