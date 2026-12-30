import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendCharts, formatKPIValue } from '../src/chartEngine.ts'

function types(metric, rows, truncated = false) {
  return recommendCharts({
    columns: ['Category', metric],
    rows,
    truncated
  }).map(chart => chart.type)
}

function assertComposition(charts, expected) {
  assert.equal(charts.includes('pie'), expected)
  assert.equal(charts.includes('donut'), expected)
}

test('Employee count supports pie and donut', () => {
  assertComposition(types('Employee Count', [
    ['HR', 20], ['IT', 40], ['Sales', 30]
  ]), true)
})

test('Total orders support pie and donut', () => {
  assertComposition(types('Total Orders', [
    ['Delivered', 74628], ['Cancelled', 3028]
  ]), true)
})

test('Average salary excludes pie and donut', () => {
  const charts = types('Average Salary', [
    ['HR', 50000], ['IT', 70000]
  ])
  assertComposition(charts, false)
  assert.ok(charts.includes('bar'))
})

test('Ratios exclude composition charts', () => {
  assertComposition(types('Conversion Rate', [
    ['A', 20], ['B', 30]
  ]), false)
})

test('Distinct counts exclude composition charts', () => {
  assertComposition(types('Distinct Employee Count', [
    ['A', 20], ['B', 30]
  ]), false)
})

test('Negative values exclude composition charts', () => {
  assertComposition(types('Total Amount', [
    ['A', 100], ['B', -20]
  ]), false)
})

test('All-zero values exclude composition charts', () => {
  assertComposition(types('Total Orders', [
    ['A', 0], ['B', 0]
  ]), false)
})

test('Truncated results exclude composition charts', () => {
  assertComposition(types('Total Orders', [
    ['A', 10], ['B', 20]
  ], true), false)
})

test('Missing values exclude composition charts', () => {
  assertComposition(types('Total Orders', [
    ['A', 10], ['B', null]
  ]), false)
})

test('Repeated categories exclude composition charts', () => {
  assertComposition(types('Total Orders', [
    ['A', 10], ['A', 20]
  ]), false)
})

test('Excessive categories exclude composition charts', () => {
  assertComposition(types('Total Orders',
    Array.from({length: 15}, (_, i) => [`Group ${i}`, i + 1])
  ), false)
})


test('Ranking charts use actual salary instead of rank', () => {
  const charts = recommendCharts({
    columns: ['Rank', 'Department', 'Average Salary'],
    rows: [
      [1, 'Executive Office', 250000],
      [2, 'IT/IS', 97064.64],
      [3, 'Software Engineering', 94989.4545]
    ],
    truncated: false
  })

  const bar = charts.find(chart => chart.type === 'bar')

  assert.ok(bar)
  assert.equal(bar.xIndex, 1)
  assert.equal(bar.yIndex, 2)
  assert.equal(bar.yColumn, 'Average Salary')
  assert.equal(
    charts.some(chart => chart.type === 'scatter'),
    false
  )
})

test('Alternative ranking position label is excluded', () => {
  const charts = recommendCharts({
    columns: ['Ranking position', 'Category', 'Total Amount'],
    rows: [
      [1, 'A', 100],
      [2, 'B', 80],
      [3, 'C', 60]
    ],
    truncated: false
  })

  const bar = charts.find(chart => chart.type === 'bar')

  assert.ok(bar)
  assert.equal(bar.yColumn, 'Total Amount')
  assertComposition(charts.map(chart => chart.type), false)
})

test('Ranking metadata alone does not become a KPI', () => {
  const charts = recommendCharts({
    columns: ['Rank'],
    rows: [[1]],
    truncated: false
  })

  assert.deepEqual(
    charts.map(chart => chart.type),
    ['table']
  )
})


test('Percentage KPI includes percentage symbol', () => {
  assert.equal(
    formatKPIValue(74.628, 'Percentage'),
    '74.628%'
  )
})

test('Explicit percentage unit is preserved', () => {
  assert.equal(
    formatKPIValue(3.028, 'Contribution (%)'),
    '3.028%'
  )
})

test('Zero percentage is formatted correctly', () => {
  assert.equal(formatKPIValue(0, 'Percentage'), '0%')
})

test('Ordinary salary remains a numerical value', () => {
  assert.equal(
    formatKPIValue(69020.6849, 'Average Salary'),
    '69,020.6849'
  )
})

test('Ratios are not automatically converted', () => {
  assert.equal(
    formatKPIValue(0.75, 'Ratio'),
    '0.75'
  )
})

test('Missing KPI values are not represented as zero', () => {
  assert.equal(
    formatKPIValue(null, 'Percentage'),
    'Not available'
  )
})
