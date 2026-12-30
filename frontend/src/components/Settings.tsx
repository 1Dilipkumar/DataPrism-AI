import {
  getDatasetStorageStatus,
  getConversationStorageStatus,
  clearDatasetCache,
  getErrorMessage,
} from '../api'

import type {
  DatasetStorageStatus,
  ConversationStorageStatus,
} from '../api'


import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import {
  Settings2,
  BrainCircuit,
  Palette,
  Database,
  ShieldCheck,
  Wrench,
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  RefreshCw,
  LoaderCircle,
  Download,
  Sparkles,
  Info,
} from 'lucide-react'

import type { Dataset, AIStatus } from '../api'


// ==================================================
// TYPES AND CONFIGURATION
// ==================================================

interface SettingsProps {
  activeDataset: Dataset | null
  onOpenDataHub: () => void
}

interface Preferences {
  animations: boolean
}

interface DiagnosticCheck {
  name: string
  status: string
  details: unknown
}

interface Diagnostics {
  status: string
  passed: number
  failed: number
  skipped: number
  checks: DiagnosticCheck[]
}

type Section =
  | 'general'
  | 'assistant'
  | 'appearance'
  | 'storage'
  | 'privacy'
  | 'advanced'

const PREFERENCE_KEY = 'eclipse-user-preferences-v1'

const PANEL =
  'rounded-2xl border border-[#252734] bg-[#13141c] p-5 md:p-6'

const BUTTON =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-[#30313d] px-4 py-3 text-sm text-slate-300 transition hover:border-violet-500/50 disabled:opacity-40'

const SECTIONS = [
  {
    id: 'general',
    label: 'General',
    description: 'Application information',
    icon: Settings2,
  },
  {
    id: 'assistant',
    label: 'AI Assistant',
    description: 'Local intelligence and models',
    icon: BrainCircuit,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    description: 'Visual experience',
    icon: Palette,
  },
  {
    id: 'storage',
    label: 'Data & Storage',
    description: 'Manage your datasets',
    icon: Database,
  },
  {
    id: 'privacy',
    label: 'Privacy & Security',
    description: 'Data handling and protection',
    icon: ShieldCheck,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    description: 'Troubleshooting and diagnostics',
    icon: Wrench,
  },
] as const


// ==================================================
// UTILITIES
// ==================================================

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem(PREFERENCE_KEY) || '{}'
    )

    return {
      animations: saved.animations !== false,
    }

  } catch {
    return {
      animations: true,
    }
  }
}

async function requestJSON<T>(
  path: string,
  signal?: AbortSignal
): Promise<T> {

  const response = await fetch(path, {
    signal,
    cache: 'no-store',
  })

  if (!response.ok) {
    throw new Error(
      `Request failed (${response.status}).`
    )
  }

  return response.json() as Promise<T>
}

function downloadJSON(data: unknown) {

  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: 'application/json' }
  )

  const url = URL.createObjectURL(blob)

  const anchor = document.createElement('a')

  anchor.href = url

  anchor.download =
    'eclipse-diagnostics.json'

  document.body.appendChild(anchor)

  anchor.click()
  anchor.remove()

  window.setTimeout(
    () => URL.revokeObjectURL(url),
    10000
  )
}


// ==================================================
// REUSABLE COMPONENTS
// ==================================================

function SectionHeading({
  title,
  description,
}: {
  title: string
  description: string
}) {
  return (
    <div className="mb-6">
      <h2 className="text-xl font-semibold text-white">
        {title}
      </h2>

      <p className="mt-2 text-sm leading-6 text-slate-400">
        {description}
      </p>
    </div>
  )
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#252734] py-5 last:border-b-0">

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-white">
          {label}
        </p>

        {description && (
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {description}
          </p>
        )}
      </div>

      <div className="max-w-full break-words text-sm text-slate-300">
        {children}
      </div>

    </div>
  )
}

function Notice({
  children,
}: {
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#30313d] bg-[#0f1017] p-4 text-sm leading-6 text-slate-400">

      <Info
        size={18}
        className="mt-1 shrink-0 text-violet-400"
      />

      <div>{children}</div>

    </div>
  )
}


// ==================================================
// SETTINGS WORKSPACE
// ==================================================

export default function Settings({
  activeDataset,
  onOpenDataHub,
}: SettingsProps) {

  const [section, setSection] =
    useState<Section>('general')

  const [preferences, setPreferences] =
    useState<Preferences>(readPreferences)

  const [aiStatus, setAIStatus] =
    useState<AIStatus | null>(null)

  const [datasets, setDatasets] =
    useState<Dataset[]>([])

  const [loading, setLoading] =
    useState(false)

  const [error, setError] =
    useState('')

  const [preferenceError, setPreferenceError] =
    useState('')

  const [refreshKey, setRefreshKey] =
    useState(0)

  const [diagnostics, setDiagnostics] =
    useState<Diagnostics | null>(null)

  const [diagnosticLoading, setDiagnosticLoading] =
    useState(false)

  const [diagnosticError, setDiagnosticError] =
    useState('')

  const [technicalDetails, setTechnicalDetails] =
    useState<Record<string, unknown> | null>(null)

  const [technicalLoading, setTechnicalLoading] =
    useState(false)


  const [datasetStorage, setDatasetStorage] =
    useState<DatasetStorageStatus | null>(null)

  const [conversationStorage, setConversationStorage] =
    useState<ConversationStorageStatus | null>(null)

  const [cacheLoading, setCacheLoading] =
    useState(false)

  const [cacheMessage, setCacheMessage] =
    useState('')

  const [cacheError, setCacheError] =
    useState('')

  function formatStorageBytes(value: number) {

    if (!Number.isFinite(value) || value < 0) {
      return 'Not available'
    }

    if (value === 0) return '0 B'

    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']

    const index = Math.min(
      Math.floor(Math.log(value) / Math.log(1024)),
      units.length - 1,
    )

    return `${(value / 1024 ** index).toLocaleString(
      undefined,
      { maximumFractionDigits: 2 }
    )} ${units[index]}`
  }

  async function releaseMemoryCache() {

    if (cacheLoading || loading) return

    setCacheLoading(true)
    setCacheMessage('')
    setCacheError('')

    try {

      const result = await clearDatasetCache()

      setCacheMessage(
        `${result.released_datasets} cached dataset(s) released. Saved datasets and conversations remain unchanged.`
      )

      setRefreshKey(value => value + 1)

    } catch (requestError) {

      setCacheError(
        getErrorMessage(requestError)
      )

    } finally {

      setCacheLoading(false)
    }
  }

  const storagePercentage = datasetStorage
    ? Math.min(
        100,
        Math.max(
          0,
          datasetStorage.used_bytes /
            Math.max(1, datasetStorage.maximum_storage_bytes) *
            100
        )
      )
    : 0


  // Load information only when needed.

  useEffect(() => {

    if (
      section !== 'assistant' &&
      section !== 'storage'
    ) {
      return
    }

    const controller = new AbortController()

    setLoading(true)
    setError('')

    const timeout = window.setTimeout(
      () => controller.abort(),
      15000
    )

    let cancelled = false

    async function load() {

      try {

        if (section === 'assistant') {

          const data = await requestJSON<AIStatus>(
            '/api/ai/status',
            controller.signal
          )

          if (!cancelled) {
            setAIStatus(data)
          }

        } else {

          const [
            data,
            storage,
            conversationInfo,
          ] = await Promise.all([

            requestJSON<{ datasets: Dataset[] }>(
              '/api/datasets',
              controller.signal
            ),

            getDatasetStorageStatus(
              controller.signal
            ),

            getConversationStorageStatus(
              controller.signal
            ),

          ])

          if (!cancelled) {

            setDatasets(data.datasets || [])

            setDatasetStorage(storage)

            setConversationStorage(
              conversationInfo
            )
          }
        }

      } catch (err) {

        if (!cancelled) {
          setError(
            controller.signal.aborted
              ? 'The request timed out.'
              : err instanceof Error
                ? err.message
                : 'Unable to load information.'
          )
        }

      } finally {

        window.clearTimeout(timeout)

        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeout)
    }

  }, [section, refreshKey])


  function updateAnimations(enabled: boolean) {

    const updated = {
      ...preferences,
      animations: enabled,
    }

    try {

      localStorage.setItem(
        PREFERENCE_KEY,
        JSON.stringify(updated)
      )

      setPreferences(updated)
      setPreferenceError('')

    } catch {

      setPreferenceError(
        'Unable to save preferences in this browser.'
      )
    }
  }


  async function runDiagnostics() {

    if (diagnosticLoading) return

    setDiagnosticLoading(true)
    setDiagnosticError('')

    try {

      const result = await requestJSON<Diagnostics>(
        '/api/system/diagnostics',
        AbortSignal.timeout(30000)
      )

      setDiagnostics(result)

    } catch (err) {

      setDiagnosticError(
        err instanceof Error
          ? err.message
          : 'Diagnostics could not complete.'
      )

    } finally {
      setDiagnosticLoading(false)
    }
  }


  async function inspectTechnicalDetails() {

    if (technicalLoading) return

    setTechnicalLoading(true)
    setDiagnosticError('')

    try {

      const signal = AbortSignal.timeout(15000)

      const [resources, environment, information] =
        await Promise.all([

          requestJSON(
            '/api/system/resources',
            signal
          ),

          requestJSON(
            '/api/system/environment',
            signal
          ),

          requestJSON(
            '/api/system/information',
            signal
          ),

        ])

      setTechnicalDetails({
        resources,
        environment,
        information,
      })

    } catch (err) {

      setDiagnosticError(
        err instanceof Error
          ? err.message
          : 'Unable to inspect technical details.'
      )

    } finally {
      setTechnicalLoading(false)
    }
  }


  return (
    <section className="mx-auto w-full max-w-[1500px] space-y-7 p-4 md:p-8">

      {/* HEADER */}

      <header>

        <div className="mb-3 flex items-center gap-2 text-xs tracking-[0.2em] text-violet-400">
          <Settings2 size={15} />
          PREFERENCES
        </div>

        <h1 className="text-3xl font-semibold text-white">
          Settings
        </h1>

        <p className="mt-2 text-sm text-slate-400">
          Manage your DataPrism AI experience.
        </p>

      </header>


      <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">

        {/* SETTINGS NAVIGATION */}

        <nav className="space-y-2 rounded-2xl border border-[#252734] bg-[#13141c] p-3">

          {SECTIONS.map(item => {

            const Icon = item.icon

            return (
              <button
                key={item.id}
                onClick={() => setSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition ${
                  section === item.id
                    ? 'bg-violet-500/10 text-violet-300'
                    : 'text-slate-400 hover:bg-white/5'
                }`}
              >

                <Icon
                  size={19}
                  className="shrink-0"
                />

                <div className="min-w-0 flex-1">

                  <p className="text-sm font-medium">
                    {item.label}
                  </p>

                  <p className="mt-1 text-[11px] text-slate-500">
                    {item.description}
                  </p>

                </div>

                <ChevronRight
                  size={14}
                  className="shrink-0"
                />

              </button>
            )
          })}

        </nav>


        {/* CONTENT */}

        <div className="min-w-0 space-y-5">


          {/* GENERAL */}

          {section === 'general' && (
            <div className={PANEL}>

              <SectionHeading
                title="General"
                description="Information about your DataPrism AI application."
              />

              <div className="mb-6 flex items-center gap-4 rounded-xl border border-violet-500/15 bg-violet-500/5 p-5">

                <div className="rounded-2xl bg-violet-500/10 p-4 text-violet-400">
                  <Sparkles size={28} />
                </div>

                <div>

                  <h3 className="font-semibold text-white">
                    DataPrism AI
                  </h3>

                  <p className="mt-1 text-sm text-slate-400">
                    Universal Data Intelligence
                  </p>

                </div>

              </div>

              <SettingRow label="Release channel">
                Development
              </SettingRow>

              <SettingRow label="Processing mode">
                Local intelligence
              </SettingRow>

              <SettingRow label="Interface language">
                English
              </SettingRow>

              <SettingRow label="Available workspaces">
                9
              </SettingRow>

              <SettingRow label="Supported report formats">
                PDF, Excel, JSON
              </SettingRow>

            </div>
          )}


          {/* AI ASSISTANT */}

          {section === 'assistant' && (
            <div className={PANEL}>

              <SectionHeading
                title="AI Assistant"
                description="View the intelligence powering your conversations and data analysis."
              />

              {loading && (
                <p className="flex items-center gap-2 py-4 text-sm text-slate-400">
                  <LoaderCircle
                    size={17}
                    className="animate-spin"
                  />
                  Checking AI provider...
                </p>
              )}

              {error && (
                <Notice>{error}</Notice>
              )}

              <SettingRow label="AI provider">
                {aiStatus?.provider || 'Ollama'}
              </SettingRow>

              <SettingRow label="Configured model">
                {aiStatus?.model || 'Not available'}
              </SettingRow>

              <SettingRow label="Connection status">

                <span className={
                  aiStatus?.status === 'online'
                    ? 'text-emerald-400'
                    : 'text-slate-400'
                }>
                  {aiStatus?.status || 'Unknown'}
                </span>

              </SettingRow>

              <h3 className="mb-3 mt-6 text-sm font-medium text-white">
                Installed models
              </h3>

              <div className="space-y-2">

                {(aiStatus?.available_models || []).map(
                  model => (

                    <div
                      key={model}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#252734] bg-[#0f1017] p-4"
                    >

                      <div className="flex items-center gap-3">

                        <BrainCircuit
                          size={18}
                          className="text-violet-400"
                        />

                        <span className="text-sm text-white">
                          {model}
                        </span>

                      </div>

                      <span className="text-xs text-slate-400">
                        {model === aiStatus?.model
                          ? 'Configured'
                          : 'Available'}
                      </span>

                    </div>
                  )
                )}

              </div>

              <div className="mt-5">

                <Notice>
                  Model switching is not yet enabled
                  from the interface. The configured
                  model is managed by the local backend.
                </Notice>

              </div>

              <button
                className={`${BUTTON} mt-5`}
                disabled={loading}
                onClick={() =>
                  setRefreshKey(value => value + 1)
                }
              >
                <RefreshCw size={15} />
                Refresh model information
              </button>

            </div>
          )}


          {/* APPEARANCE */}

          {section === 'appearance' && (
            <div className={PANEL}>

              <SectionHeading
                title="Appearance"
                description="Customize the visual experience and reduce unnecessary animation."
              />

              <SettingRow
                label="Application theme"
                description="DataPrism AI signature dark interface."
              >

                <span className="inline-flex items-center gap-2 rounded-lg border border-[#30313d] bg-[#0b0b0f] px-3 py-2">

                  <span className="h-4 w-4 rounded-full border border-violet-500 bg-[#13141c]" />

                  Eclipse Dark

                </span>

              </SettingRow>

              <SettingRow
                label="3D intelligence animation"
                description="Save your preferred animation setting for the Overview workspace."
              >

                <button
                  type="button"
                  role="switch"
                  aria-label="3D intelligence animation"
                  aria-checked={preferences.animations}
                  onClick={() =>
                    updateAnimations(
                      !preferences.animations
                    )
                  }
                  className={`relative h-7 w-12 rounded-full transition ${
                    preferences.animations
                      ? 'bg-violet-600'
                      : 'bg-[#353642]'
                  }`}
                >

                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${
                    preferences.animations
                      ? 'left-6'
                      : 'left-1'
                  }`} />

                </button>

              </SettingRow>

              {preferenceError && (
                <Notice>{preferenceError}</Notice>
              )}

              <button
                className={`${BUTTON} mt-5`}
                onClick={() => updateAnimations(true)}
              >
                <RefreshCw size={15} />
                Restore defaults
              </button>

              <p className="mt-4 text-xs leading-5 text-slate-500">
                Preferences are stored in this browser.
                Operating system reduced-motion
                preferences will also be respected.
              </p>

            </div>
          )}


          {/* DATA AND STORAGE */}

          {section === 'storage' && (
            <div className={PANEL}>

              <SectionHeading
                title="Data & Storage"
                description="Review your datasets and manage your analytical workspace."
              />

              <SettingRow label="Active dataset">
                {activeDataset?.filename || 'None selected'}
              </SettingRow>

              <SettingRow label="Saved datasets">
                {loading
                  ? 'Loading...'
                  : datasetStorage
                    ? `${datasetStorage.dataset_count} / ${datasetStorage.maximum_datasets}`
                    : 'Not available'}
              </SettingRow>

              <SettingRow label="Maximum upload size">
                25 MB
              </SettingRow>

              <SettingRow label="Supported file types">
                CSV, XLSX, XLS
              </SettingRow>

              <SettingRow label="Current storage mode">

                {datasetStorage?.persistent_storage_enabled
                  ? (
                    <span className="text-emerald-400">
                      Persistent local storage
                    </span>
                  )
                  : 'Not available'}

              </SettingRow>

              {loading && (

                <div
                  role="status"
                  className="flex items-center gap-2 py-4 text-sm text-slate-400"
                >
                  <LoaderCircle
                    size={17}
                    className="animate-spin"
                  />
                  Updating storage information...
                </div>

              )}

              {datasetStorage && (

                <div className="my-6 rounded-xl border border-[#252734] bg-[#0f1017] p-5">

                  <h3 className="text-sm font-semibold text-white">
                    Dataset storage capacity
                  </h3>

                  <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-slate-400">

                    <span>
                      {formatStorageBytes(datasetStorage.used_bytes)} used
                    </span>

                    <span>
                      {formatStorageBytes(datasetStorage.maximum_storage_bytes)} limit
                    </span>

                  </div>

                  <div
                    role="progressbar"
                    aria-label="Dataset storage usage"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(storagePercentage)}
                    className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#252734]"
                  >

                    <div
                      className={`h-full rounded-full transition-all ${
                        storagePercentage >= 90
                          ? 'bg-amber-500'
                          : 'bg-violet-500'
                      }`}
                      style={{
                        width: `${storagePercentage}%`
                      }}
                    />

                  </div>

                  <p className="mt-3 text-xs text-slate-500">

                    {storagePercentage.toFixed(2)}% of dataset quota used

                  </p>

                  <SettingRow label="Available disk space">
                    {formatStorageBytes(
                      datasetStorage.free_disk_bytes
                    )}
                  </SettingRow>

                </div>

              )}

              <h3 className="mb-2 mt-6 text-sm font-semibold text-white">
                Conversation storage
              </h3>

              <SettingRow label="Storage engine">
                {conversationStorage?.engine || 'Not available'}
              </SettingRow>

              <SettingRow label="Saved conversations">
                {conversationStorage
                  ? `${conversationStorage.conversation_count} / ${conversationStorage.maximum_conversations}`
                  : 'Not available'}
              </SettingRow>

              <SettingRow label="Saved messages">
                {conversationStorage?.message_count.toLocaleString()
                  ?? 'Not available'}
              </SettingRow>

              <SettingRow label="Conversation database size">
                {conversationStorage
                  ? formatStorageBytes(
                      conversationStorage.storage_bytes
                    )
                  : 'Not available'}
              </SettingRow>

              <SettingRow label="Database storage target">
                {conversationStorage
                  ? formatStorageBytes(
                      conversationStorage.target_database_limit_bytes
                    )
                  : 'Not available'}
              </SettingRow>

              <h3 className="mb-2 mt-6 text-sm font-semibold text-white">
                Memory management
              </h3>

              <SettingRow
                label="Cached datasets"
                description="Recently accessed datasets retained for faster analysis."
              >
                {datasetStorage
                  ? `${datasetStorage.cached_datasets} / ${datasetStorage.maximum_cached_datasets}`
                  : 'Not available'}
              </SettingRow>

              <SettingRow
                label="Cache strategy"
                description="Older cached datasets are released when necessary."
              >
                Least recently used
              </SettingRow>

              <div className="my-5 flex flex-wrap gap-3">

                <button
                  type="button"
                  className={BUTTON}
                  disabled={loading || cacheLoading}
                  onClick={() =>
                    setRefreshKey(value => value + 1)
                  }
                >
                  <RefreshCw
                    size={15}
                    className={loading ? 'animate-spin' : ''}
                  />
                  Refresh storage information
                </button>

                <button
                  type="button"
                  className={BUTTON}
                  disabled={
                    loading ||
                    cacheLoading ||
                    !datasetStorage ||
                    datasetStorage.cached_datasets === 0
                  }
                  onClick={() => void releaseMemoryCache()}
                >
                  {cacheLoading
                    ? <LoaderCircle
                        size={15}
                        className="animate-spin"
                      />
                    : <RefreshCw size={15} />}

                  {cacheLoading
                    ? 'Releasing cache...'
                    : 'Clear memory cache'}
                </button>

              </div>

              {cacheMessage && (

                <div
                  role="status"
                  className="my-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm text-emerald-300"
                >
                  {cacheMessage}
                </div>

              )}

              {cacheError && (

                <div
                  role="alert"
                  className="my-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-300"
                >
                  {cacheError}
                </div>

              )}

              {error && (
                <Notice>{error}</Notice>
              )}

              <div className="my-5 space-y-2">

                {datasets.map(dataset => (

                  <div
                    key={dataset.dataset_id}
                    className="rounded-xl border border-[#252734] bg-[#0f1017] p-4"
                  >

                    <p className="break-all text-sm font-medium text-white">
                      {dataset.filename}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      {dataset.rows.toLocaleString()} records
                      {' · '}
                      {dataset.columns} columns
                      {' · '}
                      {dataset.domain}
                    </p>

                  </div>
                ))}

              </div>

              <Notice>
                Uploaded datasets and original files are
                stored locally on disk. Conversations,
                generated SQL and analytical results are
                retained in a local SQLite database.
                Restarting the application does not normally
                delete saved data. Clearing the memory cache
                does not delete persistent files.
                Local storage is not a substitute for backups.
              </Notice>

              <button
                onClick={onOpenDataHub}
                className="mt-5 flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium text-white"
              >
                Manage datasets
                <ArrowRight size={16} />
              </button>

            </div>
          )}


          {/* PRIVACY */}

          {section === 'privacy' && (
            <div className={PANEL}>

              <SectionHeading
                title="Privacy & Security"
                description="Understand how DataPrism AI processes and protects your information."
              />

              <SettingRow
                label="Local processing"
                description="Analytics and AI processing run on your computer."
              >
                <CheckCircle2
                  size={20}
                  className="text-emerald-400"
                />
              </SettingRow>

              <SettingRow
                label="Original dataset preservation"
                description="Cleaning operations use a separate working copy."
              >
                <CheckCircle2
                  size={20}
                  className="text-emerald-400"
                />
              </SettingRow>

              <SettingRow
                label="Read-only SQL"
                description="Analytical queries cannot directly modify uploaded data."
              >
                <CheckCircle2
                  size={20}
                  className="text-emerald-400"
                />
              </SettingRow>

              <SettingRow label="Authentication">
                <span className="text-amber-400">
                  Not enabled
                </span>
              </SettingRow>

              <SettingRow label="Persistent data storage">
                <span className="text-emerald-400">
                  Enabled locally
                </span>
              </SettingRow>

              <SettingRow
                label="Application-level encryption"
                description="Saved datasets and conversations rely on operating system storage protection."
              >
                <span className="text-amber-400">
                  Not enabled
                </span>
              </SettingRow>

              <SettingRow
                label="Conversation retention"
                description="Conversations remain stored until explicitly deleted."
              >
                Persistent
              </SettingRow>

              <div className="mt-5">

                <Notice>
                  This development version is intended
                  for local use. Do not expose it directly
                  to the public internet. Authentication
                  and additional security controls are
                  pending.
                </Notice>

              </div>

            </div>
          )}


          {/* ADVANCED */}

          {section === 'advanced' && (
            <div className={PANEL}>

              <SectionHeading
                title="Advanced & Diagnostics"
                description="Optional troubleshooting tools for checking application health."
              />

              <Notice>
                Technical information is collected only
                when requested. Continuous hardware
                monitoring is disabled.
              </Notice>

              <div className="my-5 flex flex-wrap gap-3">

                <button
                  className={BUTTON}
                  disabled={diagnosticLoading}
                  onClick={() => void runDiagnostics()}
                >

                  {diagnosticLoading
                    ? <LoaderCircle
                        size={16}
                        className="animate-spin"
                      />
                    : <Wrench size={16} />}

                  {diagnosticLoading
                    ? 'Checking...'
                    : 'Run diagnostics'}

                </button>

                <button
                  className={BUTTON}
                  disabled={technicalLoading}
                  onClick={() =>
                    void inspectTechnicalDetails()
                  }
                >

                  {technicalLoading
                    ? <LoaderCircle
                        size={16}
                        className="animate-spin"
                      />
                    : <Info size={16} />}

                  Inspect technical details

                </button>

              </div>

              {diagnosticError && (
                <div className="mb-4 flex items-center gap-2 text-sm text-rose-400">
                  <CircleAlert size={17} />
                  {diagnosticError}
                </div>
              )}

              {diagnostics && (

                <div className="space-y-3">

                  <div className="rounded-xl border border-[#252734] bg-[#0f1017] p-4">

                    <p className="font-medium text-white">
                      System status: {diagnostics.status}
                    </p>

                    <p className="mt-2 text-sm text-slate-400">
                      {diagnostics.passed} passed
                      {' · '}
                      {diagnostics.failed} failed
                      {' · '}
                      {diagnostics.skipped} skipped
                    </p>

                  </div>

                  {diagnostics.checks.map(check => (

                    <details
                      key={check.name}
                      className="rounded-xl border border-[#252734] p-4"
                    >

                      <summary className="cursor-pointer text-sm text-slate-300">
                        {check.name}
                        {' — '}
                        <span className={
                          check.status === 'passed'
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }>
                          {check.status}
                        </span>
                      </summary>

                      <pre className="mt-4 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#0b0b0f] p-3 text-xs text-slate-400">
                        {JSON.stringify(
                          check.details,
                          null,
                          2
                        )}
                      </pre>

                    </details>
                  ))}

                </div>
              )}

              {technicalDetails && (

                <details className="mt-5 rounded-xl border border-[#252734] p-4">

                  <summary className="cursor-pointer text-sm text-slate-300">
                    Technical system information
                  </summary>

                  <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-[#0b0b0f] p-4 text-xs text-slate-400">
                    {JSON.stringify(
                      technicalDetails,
                      null,
                      2
                    )}
                  </pre>

                </details>
              )}

              {(diagnostics || technicalDetails) && (

                <button
                  className={`${BUTTON} mt-5`}
                  onClick={() => downloadJSON({
                    generated_at:
                      new Date().toISOString(),
                    diagnostics,
                    technical_details:
                      technicalDetails,
                  })}
                >
                  <Download size={16} />
                  Export diagnostic information
                </button>

              )}

              <p className="mt-5 text-xs leading-5 text-slate-500">
                Diagnostics do not modify uploaded data.
                Review exported technical information
                before sharing it.
              </p>

            </div>
          )}

        </div>

      </div>

      <footer className="border-t border-[#252734] py-4 text-xs text-slate-500">
        DataPrism AI · Universal Data Intelligence
      </footer>

    </section>
  )
}
