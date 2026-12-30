
import { useEffect, useRef, useState } from 'react'

import {
  FileText,
  FileSpreadsheet,
  FileJson,
  Files,
  BriefcaseBusiness,
  ShieldCheck,
  ChartNoAxesCombined,
  Database,
  Download,
  RefreshCw,
  LoaderCircle,
  CircleAlert,
  CheckCircle2,
  Eye,
  Settings2,
  ArrowRight,
  LockKeyhole,
} from 'lucide-react'

import type { Dataset } from '../api'


// ==================================================
// TYPES
// ==================================================

type ReportFormat = 'pdf' | 'xlsx' | 'json'

type ReportType =
  | 'executive'
  | 'comprehensive'
  | 'quality'
  | 'analytical'

interface ReportProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
}

interface ReportTemplate {
  id: ReportType
  title: string
  sections: string[]
}

interface Capabilities {
  version: string
  formats: ReportFormat[]
  report_types: ReportTemplate[]
  available_sections: string[]
}

interface ReportKPI {
  label: string
  value: number | null
  source_column?: string
  calculation?: string
}

interface ReportInsight {
  title: string
  message: string
}

interface ReportChart {
  id: string
  title: string
  y_label: string
  data: {
    label: string
    value: number
  }[]
}

interface ReportDocument {
  report_version: string
  report_type: ReportType
  title: string
  generated_at: string
  dataset_name: string
  domain: string
  scope: string
  sections: string[]
  warnings: string[]
  content: {
    summary?: Record<string, unknown>
    kpis?: ReportKPI[]
    insights?: ReportInsight[]
    charts?: ReportChart[]
    quality?: Record<string, unknown>
    schema?: Record<string, unknown>[]
    methodology?: string[]
  }
}

interface ReportConfiguration {
  report_type: ReportType
  title: string
  sections: string[]
}


// ==================================================
// CONFIGURATION
// ==================================================

const SECTION_LABELS: Record<string, string> = {
  summary: 'Executive summary',
  kpis: 'Performance indicators',
  insights: 'Analytical findings',
  charts: 'Visual analysis',
  quality: 'Data quality',
  schema: 'Dataset schema',
  methodology: 'Methodology and limitations',
}

const TEMPLATES = [
  {
    id: 'executive',
    name: 'Executive',
    description: 'Management summary and key findings',
    icon: BriefcaseBusiness,
  },
  {
    id: 'comprehensive',
    name: 'Comprehensive',
    description: 'Complete dataset intelligence report',
    icon: Files,
  },
  {
    id: 'quality',
    name: 'Data Quality',
    description: 'Data quality and cleaning assessment',
    icon: ShieldCheck,
  },
  {
    id: 'analytical',
    name: 'Analytical',
    description: 'Performance indicators and visual analysis',
    icon: ChartNoAxesCombined,
  },
] as const

const FORMATS = [
  {
    id: 'pdf',
    name: 'PDF Report',
    description: 'Professional printable document',
    icon: FileText,
    color: '#e11d48',
  },
  {
    id: 'xlsx',
    name: 'Excel Workbook',
    description: 'Editable worksheets and charts',
    icon: FileSpreadsheet,
    color: '#10b981',
  },
  {
    id: 'json',
    name: 'JSON Document',
    description: 'Structured analytical results',
    icon: FileJson,
    color: '#a78bfa',
  },
] as const

const PANEL =
  'rounded-2xl border border-[#252734] bg-[#13141c] p-5'

const INPUT =
  'w-full rounded-xl border border-[#30313d] bg-[#0f1017] px-4 py-3 text-sm text-white outline-none focus:border-violet-500'


// ==================================================
// UTILITIES
// ==================================================

function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'Not available'
  }

  if (typeof value === 'number') {
    return value.toLocaleString('en-US', {
      maximumFractionDigits: 4,
    })
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No'
  }

  if (typeof value === 'object') {
    return JSON.stringify(value)
  }

  return String(value)
}

function friendlyName(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, char => char.toUpperCase())
}

async function responseError(
  response: Response
): Promise<string> {
  try {
    const data = await response.json()

    if (typeof data.detail === 'string') {
      return data.detail
    }

    if (typeof data.detail?.message === 'string') {
      return data.detail.message
    }
  } catch {
    // Use the HTTP status fallback.
  }

  return `Request failed (${response.status}).`
}

function downloadBlob(
  blob: Blob,
  filename: string
) {
  const url = URL.createObjectURL(blob)

  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = filename

  document.body.appendChild(anchor)

  anchor.click()
  anchor.remove()

  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 10000)
}


// ==================================================
// REPORT PREVIEW COMPONENTS
// ==================================================

function PreviewHeading({
  children,
}: {
  children: string
}) {
  return (
    <h3 className="mb-4 border-b border-[#e2e8f0] pb-3 text-lg font-semibold text-[#6d28d9]">
      {children}
    </h3>
  )
}

function PreviewTable({
  headers,
  rows,
}: {
  headers: string[]
  rows: unknown[][]
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-[#e2e8f0]">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-[#171827] text-white">
          <tr>
            {headers.map(header => (
              <th
                key={header}
                className="px-4 py-3 font-medium"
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
              className="border-b border-[#e2e8f0] last:border-0 even:bg-[#f8fafc]"
            >
              {row.map((value, column) => (
                <td
                  key={column}
                  className="max-w-md break-words px-4 py-3 align-top text-[#334155]"
                >
                  {formatValue(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PreviewChart({
  chart,
}: {
  chart: ReportChart
}) {
  const points = chart.data
    .filter(point => Number.isFinite(point.value))
    .slice(0, 12)

  const minimum = Math.min(
    0,
    ...points.map(point => point.value)
  )

  const maximum = Math.max(
    0,
    ...points.map(point => point.value)
  )

  const span = maximum - minimum || 1
  const zero = (-minimum / span) * 100

  return (
    <div className="rounded-xl border border-[#e2e8f0] p-4">
      <h4 className="mb-1 font-semibold text-[#1e293b]">
        {chart.title}
      </h4>

      <p className="mb-4 text-xs text-[#64748b]">
        {chart.y_label}
      </p>

      <div className="space-y-3">
        {points.map((point, index) => {
          const endpoint =
            ((point.value - minimum) / span) * 100

          return (
            <div key={index}>
              <div className="mb-1 flex justify-between gap-4 text-xs text-[#475569]">
                <span className="break-all">
                  {point.label}
                </span>

                <span className="shrink-0 font-medium">
                  {formatValue(point.value)}
                </span>
              </div>

              <div className="relative h-3 overflow-hidden rounded bg-[#f1f5f9]">
                <div
                  className="absolute top-0 h-full rounded bg-[#8b5cf6]"
                  style={{
                    left: `${Math.min(zero, endpoint)}%`,
                    width: `${Math.abs(endpoint - zero)}%`,
                  }}
                />

                <div
                  className="absolute top-0 h-full w-px bg-[#94a3b8]"
                  style={{ left: `${zero}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>

      <p className="mt-4 text-xs text-[#64748b]">
        Static comparison of up to 12 reported points.
      </p>
    </div>
  )
}

function ReportPreview({
  report,
}: {
  report: ReportDocument
}) {
  const content = report.content

  const quality = content.quality

  const recommendations = Array.isArray(
    quality?.recommendations
  )
    ? quality.recommendations as Record<string, unknown>[]
    : []

  const audit = Array.isArray(quality?.audit_log)
    ? quality.audit_log as Record<string, unknown>[]
    : []

  return (
    <article className="overflow-hidden rounded-2xl bg-white text-[#13141c] shadow-xl">
      <div className="h-2 bg-gradient-to-r from-rose-600 to-violet-600" />

      <div className="space-y-9 p-5 md:p-10">

        <header className="border-b border-[#e2e8f0] pb-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="h-9 w-9 rounded-full border-[6px] border-violet-600 border-r-rose-600" />

            <div>
              <div className="text-sm font-bold tracking-[0.2em]">
                DATAPRISM AI
              </div>

              <div className="text-[10px] tracking-widest text-[#64748b]">
                DATA INTELLIGENCE
              </div>
            </div>
          </div>

          <h2 className="break-words text-3xl font-bold">
            {report.title}
          </h2>

          <div className="mt-5 grid gap-3 text-sm text-[#475569] sm:grid-cols-2">
            <div>Dataset: {report.dataset_name}</div>
            <div>Domain: {report.domain}</div>
            <div>
              Generated:{' '}
              {new Date(report.generated_at).toLocaleString()}
            </div>
            <div>Scope: {report.scope}</div>
          </div>
        </header>

        {content.summary && (
          <section>
            <PreviewHeading>
              Executive Summary
            </PreviewHeading>

            <p className="mb-5 text-sm leading-7 text-[#475569]">
              {formatValue(content.summary.description)}
            </p>

            <PreviewTable
              headers={['Metric', 'Value']}
              rows={Object.entries(content.summary)
                .filter(([key]) => key !== 'description')
                .map(([key, value]) => [
                  friendlyName(key),
                  value,
                ])}
            />
          </section>
        )}

        {content.kpis && (
          <section>
            <PreviewHeading>
              Key Performance Indicators
            </PreviewHeading>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {content.kpis.map((kpi, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-[#e2e8f0] bg-[#faf8ff] p-4"
                >
                  <p className="text-xs text-[#64748b]">
                    {kpi.label}
                  </p>

                  <p className="mt-2 break-words text-2xl font-bold text-[#6d28d9]">
                    {formatValue(kpi.value)}
                  </p>

                  <p className="mt-2 text-xs text-[#64748b]">
                    {friendlyName(
                      kpi.calculation || 'Computed metric'
                    )}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {content.insights && (
          <section>
            <PreviewHeading>
              Key Analytical Findings
            </PreviewHeading>

            {content.insights.length === 0 && (
              <p className="text-sm text-[#64748b]">
                No automated findings are available.
              </p>
            )}

            <div className="space-y-3">
              {content.insights.map((insight, index) => (
                <div
                  key={index}
                  className="border-l-4 border-violet-500 bg-[#f5f3ff] p-4"
                >
                  <h4 className="font-semibold">
                    {insight.title}
                  </h4>

                  <p className="mt-2 text-sm leading-6 text-[#475569]">
                    {insight.message}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {content.charts && (
          <section>
            <PreviewHeading>
              Visual Analysis
            </PreviewHeading>

            <div className="grid gap-4 xl:grid-cols-2">
              {content.charts.map(chart => (
                <PreviewChart
                  key={chart.id}
                  chart={chart}
                />
              ))}
            </div>
          </section>
        )}

        {quality && (
          <section>
            <PreviewHeading>
              Data Quality Assessment
            </PreviewHeading>

            <PreviewTable
              headers={['Quality indicator', 'Value']}
              rows={Object.entries(quality)
                .filter(([, value]) =>
                  value === null ||
                  typeof value !== 'object'
                )
                .map(([key, value]) => [
                  friendlyName(key),
                  value,
                ])}
            />

            <h4 className="mb-3 mt-6 font-semibold">
              Quality Recommendations
            </h4>

            {recommendations.length === 0 ? (
              <p className="text-sm text-[#64748b]">
                No recommendations generated.
              </p>
            ) : (
              <PreviewTable
                headers={['Column', 'Recommendation']}
                rows={recommendations.map(item => [
                  item.column || 'Dataset',
                  item.message || item.type,
                ])}
              />
            )}

            <h4 className="mb-3 mt-6 font-semibold">
              Cleaning Audit
            </h4>

            {audit.length === 0 ? (
              <p className="text-sm text-[#64748b]">
                No cleaning operations recorded.
              </p>
            ) : (
              <PreviewTable
                headers={[
                  'Column',
                  'Operation',
                  'Affected rows',
                  'Description',
                ]}
                rows={audit.map(item => [
                  item.column,
                  item.operation,
                  item.affected_rows,
                  item.description,
                ])}
              />
            )}
          </section>
        )}

        {content.schema && (
          <section>
            <PreviewHeading>
              Dataset Schema
            </PreviewHeading>

            <PreviewTable
              headers={[
                'Column',
                'Data type',
                'Role',
                'Missing',
                'Review',
              ]}
              rows={content.schema.map(item => [
                item.column,
                item.data_type,
                item.analytical_role,
                item.missing_count,
                item.requires_review,
              ])}
            />
          </section>
        )}

        {content.methodology && (
          <section>
            <PreviewHeading>
              Methodology and Limitations
            </PreviewHeading>

            <ul className="list-disc space-y-3 pl-5 text-sm leading-6 text-[#475569]">
              {content.methodology.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          </section>
        )}

        {report.warnings.length > 0 && (
          <section>
            <PreviewHeading>
              Analytical Warnings
            </PreviewHeading>

            <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              {report.warnings.map((warning, index) => (
                <p key={index}>{warning}</p>
              ))}
            </div>
          </section>
        )}

        <footer className="border-t border-[#e2e8f0] pt-5 text-xs text-[#64748b]">
          DataPrism AI · Locally generated intelligence
          report · Version {report.report_version}
        </footer>

      </div>
    </article>
  )
}


// ==================================================
// MAIN REPORTS WORKSPACE
// ==================================================

export default function Reports({
  activeDataset,
  onOpenDataHub,
}: ReportProps) {
  const datasetId = activeDataset?.dataset_id

  const [capabilities, setCapabilities] =
    useState<Capabilities | null>(null)

  const [reportType, setReportType] =
    useState<ReportType>('comprehensive')

  const [title, setTitle] = useState(
    'Comprehensive Intelligence Report'
  )

  const [sections, setSections] = useState(
    Object.keys(SECTION_LABELS)
  )

  const [report, setReport] =
    useState<ReportDocument | null>(null)

  const [previewKey, setPreviewKey] =
    useState('')

  const [busy, setBusy] =
    useState<string | null>(null)

  const [error, setError] = useState('')

  const [success, setSuccess] = useState('')

  const [refreshKey, setRefreshKey] =
    useState(0)

  const [loadingCapabilities, setLoadingCapabilities] =
    useState(true)

  const requestRef =
    useRef<AbortController | null>(null)

  const busyRef = useRef(false)

  const configuration: ReportConfiguration = {
    report_type: reportType,
    title: title.trim(),
    sections,
  }

  const configurationKey = JSON.stringify(
    configuration
  )

  const previewIsCurrent =
    report !== null &&
    previewKey === configurationKey

  useEffect(() => {
    requestRef.current?.abort()
    requestRef.current = null

    busyRef.current = false

    setBusy(null)
    setReport(null)
    setPreviewKey('')
    setError('')
    setSuccess('')

    return () => {
      requestRef.current?.abort()
      requestRef.current = null
      busyRef.current = false
    }
  }, [datasetId])

  useEffect(() => {
    const controller = new AbortController()

    setLoadingCapabilities(true)

    fetch('/api/reports/capabilities', {
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) {
          throw new Error(
            await responseError(response)
          )
        }

        return response.json()
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setCapabilities(data)
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load report capabilities.'
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCapabilities(false)
        }
      })

    return () => controller.abort()
  }, [refreshKey])

  function selectTemplate(type: ReportType) {
    const template =
      capabilities?.report_types.find(
        item => item.id === type
      )

    if (!template) return

    setReportType(type)
    setTitle(template.title)
    setSections([...template.sections])
    setSuccess('')
    setError('')
  }

  function toggleSection(section: string) {
    setSections(previous =>
      previous.includes(section)
        ? previous.filter(item => item !== section)
        : [...previous, section]
    )

    setSuccess('')
  }

  async function runReport(
    format?: ReportFormat
  ) {
    if (!datasetId || busyRef.current) return

    if (sections.length === 0) {
      setError('Select at least one report section.')
      return
    }

    if (!title.trim()) {
      setError('Enter a report title.')
      return
    }

    const controller = new AbortController()

    requestRef.current = controller
    busyRef.current = true

    setBusy(format || 'preview')
    setError('')
    setSuccess('')

    const timeout = window.setTimeout(
      () => controller.abort(),
      120000
    )

    try {
      const endpoint = format
        ? 'export'
        : 'preview'

      const response = await fetch(
        `/api/datasets/${encodeURIComponent(datasetId)}/reports/${endpoint}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
          body: JSON.stringify({
            ...configuration,
            ...(format
              ? { output_format: format }
              : {}),
          }),
        }
      )

      if (!response.ok) {
        throw new Error(
          await responseError(response)
        )
      }

      if (format) {
        const blob = await response.blob()

        if (controller.signal.aborted) return

        const disposition = response.headers.get(
          'content-disposition'
        )

        const filename =
          disposition?.match(/filename="([^"]+)"/)?.[1] ||
          `eclipse-report.${format}`

        downloadBlob(blob, filename)

        setSuccess(
          `${format.toUpperCase()} download initiated.`
        )

      } else {
        const data = await response.json()

        if (controller.signal.aborted) return

        if (
          !data.report ||
          !data.report.content
        ) {
          throw new Error(
            'Invalid report response.'
          )
        }

        setReport(data.report)
        setPreviewKey(configurationKey)

        setSuccess(
          'Report preview generated successfully.'
        )
      }

    } catch (err) {
      if (requestRef.current === controller) {
        setError(
          controller.signal.aborted
            ? 'Report request timed out.'
            : err instanceof Error
              ? err.message
              : 'Report generation failed.'
        )
      }

    } finally {
      window.clearTimeout(timeout)

      if (requestRef.current === controller) {
        requestRef.current = null
        busyRef.current = false
        setBusy(null)
      }
    }
  }

  if (!activeDataset) {
    return (
      <div className="flex min-h-[65vh] flex-col items-center justify-center gap-5 p-8 text-center">
        <div className="rounded-2xl bg-violet-500/10 p-6">
          <FileText
            size={44}
            className="text-violet-400"
          />
        </div>

        <h2 className="text-2xl font-semibold">
          Generate your first report
        </h2>

        <p className="max-w-md text-sm text-slate-400">
          Upload or select a dataset to generate
          professional analytical reports.
        </p>

        <button
          onClick={onOpenDataHub}
          className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm text-white"
        >
          Open Data Hub
          <ArrowRight size={16} />
        </button>
      </div>
    )
  }

  return (
    <section className="mx-auto w-full max-w-[1920px] space-y-6 p-4 md:p-6">

      {/* WORKSPACE HEADER */}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs tracking-[0.2em] text-violet-400">
            <FileText size={15} />
            INTELLIGENT REPORTING
          </div>

          <h1 className="text-3xl font-semibold text-white">
            Reports & Exports
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Transform verified analytical results
            into professional documents.
          </p>
        </div>

        <button
          disabled={!!busy || loadingCapabilities}
          onClick={() => setRefreshKey(value => value + 1)}
          className="flex items-center gap-2 rounded-xl border border-[#30313d] px-4 py-3 text-sm text-slate-300 disabled:opacity-40"
        >
          <RefreshCw
            size={16}
            className={
              loadingCapabilities
                ? 'animate-spin'
                : ''
            }
          />
          Refresh capabilities
        </button>
      </header>

      {/* ACTIVE DATASET */}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-500/20 bg-violet-500/5 p-5">
        <div className="flex items-center gap-4">
          <Database
            size={25}
            className="text-violet-400"
          />

          <div>
            <div className="break-all font-medium text-white">
              {activeDataset.filename}
            </div>

            <div className="mt-1 text-xs text-slate-400">
              {formatValue(activeDataset.rows)} records
              {' · '}
              {activeDataset.columns} columns
              {' · '}
              {activeDataset.domain}
            </div>
          </div>
        </div>

        <span className="text-xs text-emerald-400">
          Full cleaned dataset
        </span>
      </div>

      {/* REPORT TEMPLATES */}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.map(template => {
          const Icon = template.icon

          const selected =
            reportType === template.id

          return (
            <button
              key={template.id}
              disabled={!capabilities || !!busy}
              onClick={() =>
                selectTemplate(template.id)
              }
              className={`rounded-2xl border p-5 text-left transition disabled:opacity-50 ${
                selected
                  ? 'border-violet-500/60 bg-violet-500/10'
                  : 'border-[#252734] bg-[#13141c] hover:border-violet-500/40'
              }`}
            >
              <Icon
                size={23}
                className="mb-4 text-violet-400"
              />

              <h3 className="font-medium text-white">
                {template.name}
              </h3>

              <p className="mt-2 text-xs leading-5 text-slate-400">
                {template.description}
              </p>
            </button>
          )
        })}
      </div>

      {/* CONFIGURATION */}

      <div className={PANEL}>
        <div className="mb-6 flex items-center gap-2">
          <Settings2
            size={19}
            className="text-violet-400"
          />

          <h2 className="font-semibold text-white">
            Report Configuration
          </h2>
        </div>

        <fieldset
          disabled={!!busy || !capabilities}
          className="space-y-6 disabled:opacity-60"
        >
          <label className="block">
            <span className="mb-2 block text-sm text-slate-400">
              Report title
            </span>

            <input
              className={INPUT}
              value={title}
              maxLength={150}
              onChange={event => {
                setTitle(event.target.value)
                setSuccess('')
              }}
            />
          </label>

          <div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-400">
                Included sections ({sections.length}/7)
              </span>

              <button
                onClick={() =>
                  setSections(
                    Object.keys(SECTION_LABELS)
                  )
                }
                className="text-xs text-violet-400"
              >
                Select all
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Object.entries(SECTION_LABELS).map(
                ([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-[#252734] bg-[#0f1017] p-3 text-sm text-slate-300"
                  >
                    <input
                      type="checkbox"
                      checked={sections.includes(key)}
                      onChange={() => toggleSection(key)}
                      className="h-4 w-4 accent-violet-500"
                    />

                    {label}
                  </label>
                )
              )}
            </div>
          </div>
        </fieldset>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#252734] pt-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <LockKeyhole
              size={15}
              className="text-emerald-400"
            />
            Local processing · Original data preserved
          </div>

          <button
            disabled={
              !!busy ||
              !capabilities ||
              sections.length === 0 ||
              !title.trim()
            }
            onClick={() => runReport()}
            className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-40"
          >
            {busy === 'preview' ? (
              <LoaderCircle
                size={17}
                className="animate-spin"
              />
            ) : (
              <Eye size={17} />
            )}

            {busy === 'preview'
              ? 'Generating preview...'
              : 'Generate report preview'}
          </button>
        </div>
      </div>

      {/* STATUS MESSAGES */}

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/20 bg-rose-500/10 p-4 text-sm text-rose-300">
          <CircleAlert
            size={18}
            className="shrink-0"
          />
          {error}
        </div>
      )}

      {success && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-400">
          <CheckCircle2 size={18} />
          {success}
        </div>
      )}

      {/* EXPORT OPTIONS */}

      <div className={PANEL}>
        <h2 className="mb-4 font-semibold text-white">
          Export Report
        </h2>

        <div className="grid gap-3 md:grid-cols-3">
          {FORMATS.map(format => {
            const Icon = format.icon

            return (
              <button
                key={format.id}
                disabled={
                  !!busy ||
                  !capabilities ||
                  sections.length === 0 ||
                  !title.trim()
                }
                onClick={() => runReport(format.id)}
                className="flex items-center gap-4 rounded-xl border border-[#30313d] bg-[#0f1017] p-4 text-left transition hover:border-violet-500/50 disabled:opacity-40"
              >
                <Icon
                  size={28}
                  style={{ color: format.color }}
                  className="shrink-0"
                />

                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-white">
                    {format.name}
                  </div>

                  <div className="mt-1 text-xs text-slate-400">
                    {format.description}
                  </div>
                </div>

                {busy === format.id ? (
                  <LoaderCircle
                    size={17}
                    className="animate-spin text-violet-400"
                  />
                ) : (
                  <Download
                    size={17}
                    className="text-slate-400"
                  />
                )}
              </button>
            )
          })}
        </div>

        <p className="mt-4 text-xs leading-5 text-slate-500">
          Downloads use the current report configuration.
          Dashboard filters, predictive results and chat
          history are not included.
        </p>
      </div>

      {/* DOCUMENT PREVIEW */}

      {report && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold text-white">
              <Eye
                size={19}
                className="text-violet-400"
              />
              Document Preview
            </h2>

            <span className="text-xs text-slate-400">
              Browser preview
            </span>
          </div>

          {!previewIsCurrent && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm text-amber-300">
              Configuration changed. Generate a new
              preview to see the updated report.
            </div>
          )}

          <ReportPreview report={report} />
        </div>
      )}

      {!report && (
        <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#30313d] p-8 text-center">
          <FileText
            size={35}
            className="text-slate-600"
          />

          <p className="text-sm text-slate-400">
            Configure your report and generate a
            preview to inspect its contents.
          </p>
        </div>
      )}

      <footer className="flex items-center gap-2 border-t border-[#252734] py-4 text-xs text-slate-500">
        <ShieldCheck
          size={15}
          className="text-emerald-500"
        />

        DataPrism AI Reporting Engine
        {' · '}
        Version {capabilities?.version || '1.0'}
        {' · '}
        Local document generation
      </footer>

    </section>
  )
}
