
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { motion, useReducedMotion } from 'motion/react'
import type { Group } from 'three'

import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  CircleAlert,
  Cpu,
  Database,
  FileSpreadsheet,
  Layers3,
  LoaderCircle,
  MessageSquare,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
  UploadCloud,
} from 'lucide-react'

import {
  getHealth,
  getDashboard,
  getDatasets,
  getDataQuality,
  getErrorMessage,
  type AIStatus,
  type Dataset,
  type Dashboard,
} from '../api'

const IntelligenceCore = lazy(async () => {
  const { Canvas, useFrame } =
    await import('@react-three/fiber')

  

  function CoreScene() {
    const core = useRef<Group>(null)
    const rings = useRef<Group>(null)

    useFrame((state, delta) => {
      if (core.current) {
        core.current.rotation.y += delta * 0.25
        core.current.rotation.x =
          Math.sin(state.clock.elapsedTime * 0.3) * 0.2
      }

      if (rings.current) {
        rings.current.rotation.y -= delta * 0.15
        rings.current.rotation.z += delta * 0.08
      }
    })

    return (
      <>
        <ambientLight intensity={0.7} />

        <pointLight
          position={[4, 4, 4]}
          color="#a78bfa"
          intensity={25}
        />

        <pointLight
          position={[-4, -2, 3]}
          color="#e11d48"
          intensity={18}
        />

        <group ref={core}>
          <mesh>
            <icosahedronGeometry args={[1.05, 2]} />

            <meshStandardMaterial
              color="#171225"
              emissive="#4c1d95"
              emissiveIntensity={0.4}
              metalness={0.8}
              roughness={0.25}
            />
          </mesh>

          <mesh>
            <icosahedronGeometry args={[1.09, 2]} />

            <meshBasicMaterial
              color="#a78bfa"
              wireframe
              transparent
              opacity={0.42}
            />
          </mesh>

          <mesh>
            <icosahedronGeometry args={[1.35, 1]} />

            <meshBasicMaterial
              color="#e11d48"
              wireframe
              transparent
              opacity={0.14}
            />
          </mesh>
        </group>

        <group ref={rings}>
          {[0, 1, 2].map((index) => (
            <mesh
              key={index}
              rotation={[
                index * Math.PI / 3,
                index * Math.PI / 4,
                index * Math.PI / 6,
              ]}
            >
              <torusGeometry
                args={[
                  1.65 + index * 0.15,
                  0.012,
                  8,
                  80,
                ]}
              />

              <meshBasicMaterial
                color={
                  index === 1
                    ? '#e11d48'
                    : '#8b5cf6'
                }
                transparent
                opacity={0.8}
              />
            </mesh>
          ))}

          {Array.from({ length: 12 }, (_, index) => {
            const angle =
              index * Math.PI * 2 / 12

            return (
              <mesh
                key={index}
                position={[
                  Math.cos(angle) * 1.85,
                  Math.sin(angle) * 1.85,
                  Math.sin(angle * 2) * 0.45,
                ]}
              >
                <sphereGeometry
                  args={[0.035, 8, 8]}
                />

                <meshBasicMaterial
                  color={
                    index % 3 === 0
                      ? '#e11d48'
                      : '#c4b5fd'
                  }
                />
              </mesh>
            )
          })}
        </group>
      </>
    )
  }

  function IntelligenceCoreCanvas() {
    return (
      <Canvas
        camera={{
          position: [0, 0, 6.5],
          fov: 45,
        }}
        dpr={[1, 1.5]}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: 'low-power',
        }}
      >
        <CoreScene />
      </Canvas>
    )
  }

  return {
    default: IntelligenceCoreCanvas,
  }
})

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface OverviewProps {
  activeDataset: Dataset | null
  aiStatus: AIStatus | null
  onNavigate: (workspace: string) => void
  onAskQuestion: (question: string) => void
}

interface Insight {
  id: string
  title: string
  message: string
  source_columns?: string[]
}

interface ExtendedDashboard extends Dashboard {
  insights?: Insight[]
  intelligence?: {
    version?: string
    strategy?: string
  }
}

interface QualitySummary {
  recommendations_count?: number
  duplicates_removed?: number
  original_data_preserved?: boolean
}

type SystemState =
  | 'checking'
  | 'online'
  | 'unavailable'

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function formatNumber(value: unknown): string {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value)
  ) {
    return '—'
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 4,
  }).format(value)
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—'
  }

  if (bytes >= 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }

  return `${(bytes / 1024).toFixed(2)} KB`
}

function getGreeting() {
  const hour = new Date().getHours()

  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'

  return 'Good evening'
}

// --------------------------------------------------
// STATIC FALLBACK FOR THE 3D CORE
// --------------------------------------------------

function StaticCore() {
  return (
    <div className="relative flex h-full w-full items-center justify-center">

      <div className="absolute h-48 w-48 rounded-full bg-violet-600/10 blur-3xl" />

      <div className="absolute h-48 w-48 rotate-45 rounded-full border border-violet-500/30" />

      <div className="absolute h-40 w-56 -rotate-45 rounded-[50%] border border-rose-500/30" />

      <div className="absolute h-56 w-40 rotate-45 rounded-[50%] border border-violet-400/30" />

      <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-violet-400/40 bg-[#151020] shadow-[0_0_60px_#8b5cf630]">

        <BrainCircuit
          size={48}
          className="text-violet-400"
        />

      </div>
    </div>
  )
}

class CoreErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = {
    failed: false,
  }

  static getDerivedStateFromError() {
    return {
      failed: true,
    }
  }

  render() {
    if (this.state.failed) {
      return <StaticCore />
    }

    return this.props.children
  }
}

// --------------------------------------------------
// STATUS INDICATOR
// --------------------------------------------------

function StatusIndicator({
  label,
  value,
  state,
}: {
  label: string
  value: string
  state: SystemState
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 py-3 last:border-0">

      <div className="flex min-w-0 items-center gap-3">

        <span
          className={`h-2 w-2 shrink-0 rounded-full ${
            state === 'online'
              ? 'bg-emerald-400 shadow-[0_0_10px_#10b98160]'
              : state === 'checking'
                ? 'bg-amber-400'
                : 'bg-slate-500'
          }`}
        />

        <span className="text-xs text-slate-400">
          {label}
        </span>

      </div>

      <span
        className={`text-right text-xs font-medium ${
          state === 'online'
            ? 'text-emerald-400'
            : state === 'checking'
              ? 'text-amber-300'
              : 'text-slate-400'
        }`}
      >
        {value}
      </span>

    </div>
  )
}

// --------------------------------------------------
// QUICK ACTIONS
// --------------------------------------------------

const actions = [
  {
    title: 'Ask Eclipse AI',
    description:
      'Explore your data using natural language.',
    workspace: 'AI Chat',
    icon: MessageSquare,
    color: '#a78bfa',
  },
  {
    title: 'Explore Analytics',
    description:
      'Discover metrics, trends and visual insights.',
    workspace: 'Analytics',
    icon: BarChart3,
    color: '#38bdf8',
  },
  {
    title: 'Manage Datasets',
    description:
      'Upload, inspect and organize your data.',
    workspace: 'Data Hub',
    icon: Database,
    color: '#10b981',
  },
  {
    title: 'Launch SQL Studio',
    description:
      'Execute secure analytical SQL queries.',
    workspace: 'SQL Studio',
    icon: Terminal,
    color: '#e11d48',
  },
  {
    title: 'Data Quality',
    description:
      'Inspect completeness and cleaning recommendations.',
    workspace: 'Data Quality',
    icon: ShieldCheck,
    color: '#f59e0b',
  },
]

// --------------------------------------------------
// MAIN OVERVIEW WORKSPACE
// --------------------------------------------------

export default function Overview({
  activeDataset,
  aiStatus,
  onNavigate,
  onAskQuestion,
}: OverviewProps) {
  const datasetId = activeDataset?.dataset_id

  const reducedMotion = useReducedMotion()

  const [dashboard, setDashboard] =
    useState<ExtendedDashboard | null>(null)

  const [quality, setQuality] =
    useState<QualitySummary | null>(null)

  const [datasetCount, setDatasetCount] =
    useState<number | null>(null)

  const [backendStatus, setBackendStatus] =
    useState<SystemState>('checking')

  const [sqlStatus, setSQLStatus] =
    useState<SystemState>('checking')

  const [loading, setLoading] = useState(false)

  const [error, setError] = useState('')

  const [refreshKey, setRefreshKey] = useState(0)

  const [lastChecked, setLastChecked] =
    useState<string | null>(null)

  
const [animationEnabled, setAnimationEnabled] =
  useState<boolean>(() => {
    try {
      const preferences = JSON.parse(
        localStorage.getItem(
          'eclipse-user-preferences-v1'
        ) || '{}'
      )

      return preferences.animations !== false

    } catch {
      return true
    }
  })

useEffect(() => {
  try {
    const key = 'eclipse-user-preferences-v1'

    const preferences = JSON.parse(
      localStorage.getItem(key) || '{}'
    )

    localStorage.setItem(
      key,
      JSON.stringify({
        ...preferences,
        animations: animationEnabled,
      })
    )

  } catch {
    // Animation controls remain usable
    // when browser storage is unavailable.
  }
}, [animationEnabled])


  const [pageVisible, setPageVisible] =
    useState(!document.hidden)

  const [loadedDatasetId, setLoadedDatasetId] =
    useState<string | undefined>()

  // Pause the 3D scene when the browser tab is hidden.

  useEffect(() => {
    function handleVisibility() {
      setPageVisible(!document.hidden)
    }

    document.addEventListener(
      'visibilitychange',
      handleVisibility
    )

    return () => {
      document.removeEventListener(
        'visibilitychange',
        handleVisibility
      )
    }
  }, [])

  // Monitor system services.

  useEffect(() => {
    let cancelled = false
    let checking = false

    async function refreshSystem() {
      if (checking) return

      checking = true

      const results = await Promise.allSettled([
        getHealth(),

        getDatasets(),

        fetch('/api/sql/capabilities', {
          signal: AbortSignal.timeout(10000),
        }).then(async (response) => {
          if (!response.ok) {
            throw new Error('SQL API unavailable')
          }

          return response.json()
        }),
      ])

      if (cancelled) return

      setBackendStatus(
        results[0].status === 'fulfilled'
          ? 'online'
          : 'unavailable'
      )

      if (results[1].status === 'fulfilled') {
        const datasets = results[1].value?.datasets

        setDatasetCount(
          Array.isArray(datasets)
            ? datasets.length
            : null
        )
      } else {
        setDatasetCount(null)
      }

      setSQLStatus(
        results[2].status === 'fulfilled' &&
          results[2].value?.read_only === true
          ? 'online'
          : 'unavailable'
      )

      setLastChecked(
        new Date().toLocaleTimeString()
      )

      checking = false
    }

    void refreshSystem()

    const interval = window.setInterval(
      refreshSystem,
      30000
    )

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [datasetId, refreshKey])

  // Retrieve the current dataset intelligence.

  useEffect(() => {
    let cancelled = false

    setDashboard(null)
    setQuality(null)
    setError('')
    setLoadedDatasetId(undefined)

    if (!datasetId) {
      setLoading(false)
      return
    }

    setLoading(true)

    Promise.all([
      getDashboard(datasetId),
      getDataQuality(datasetId),
    ])
      .then(([dashboardData, qualityData]) => {
        if (cancelled) return

        if (!Array.isArray(dashboardData.kpis)) {
          throw new Error(
            'Invalid dashboard response.'
          )
        }

        setDashboard(
          dashboardData as ExtendedDashboard
        )

        setQuality(qualityData)
        setLoadedDatasetId(datasetId)
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(getErrorMessage(requestError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [datasetId, refreshKey])

  const currentDashboard =
    loadedDatasetId === datasetId
      ? dashboard
      : null

  const currentQuality =
    loadedDatasetId === datasetId
      ? quality
      : null

  const overview = currentDashboard?.overview

  const completeness =
    typeof overview?.completeness_percentage ===
      'number'
      ? overview.completeness_percentage
      : null

  const aiOnline = aiStatus?.status === 'online'

  const showAnimation =
    animationEnabled &&
    !reducedMotion &&
    pageVisible

  const metrics = [
    {
      label: 'Available datasets',
      value: formatNumber(datasetCount),
      icon: Database,
      color: '#a78bfa',
      detail: 'Current local session',
    },
    {
      label: 'Active records',
      value: formatNumber(activeDataset?.rows),
      icon: Layers3,
      color: '#38bdf8',
      detail: activeDataset
        ? `${activeDataset.columns} columns`
        : 'No active dataset',
    },
    {
      label: 'Data completeness',
      value:
        completeness !== null
          ? `${formatNumber(completeness)}%`
          : '—',
      icon: ShieldCheck,
      color: '#10b981',
      detail: overview
        ? `${formatNumber(overview.missing_cells)} missing cells`
        : 'Awaiting dataset analysis',
    },
    {
      label: 'Quality recommendations',
      value: formatNumber(
        currentQuality?.recommendations_count
      ),
      icon: Activity,
      color: '#f59e0b',
      detail: 'Review before applying changes',
    },
  ]

  return (
    <section className="mx-auto w-full max-w-[1600px] space-y-6 p-4 md:p-7">

      {/* HEADER */}

      <header className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-violet-400">

            <Sparkles size={15} />

            Intelligence command centre

          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-white">

            {getGreeting()}

          </h1>

          <p className="mt-2 text-sm text-slate-400">

            Welcome to your Eclipse AI workspace.

          </p>
        </div>

        <button
          onClick={() =>
            setRefreshKey((value) => value + 1)
          }
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#13141c] px-4 py-3 text-xs text-slate-300 hover:border-violet-500/40 disabled:opacity-50"
        >
          <RefreshCw
            size={15}
            className={loading ? 'animate-spin' : ''}
          />

          Refresh overview

        </button>
      </header>

      {/* INTELLIGENCE HERO */}

      <div className="relative overflow-hidden rounded-3xl border border-violet-500/15 bg-gradient-to-br from-[#181124] via-[#13141c] to-[#0d1019]">

        <div className="pointer-events-none absolute -right-20 -top-20 h-96 w-96 rounded-full bg-violet-600/10 blur-[100px]" />

        <div className="relative grid items-center lg:grid-cols-[1.15fr_0.85fr]">

          <div className="p-7 md:p-10">

            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-300">

              <BrainCircuit size={14} />

              Universal data intelligence

            </div>

            <h2 className="max-w-xl text-3xl font-semibold leading-tight tracking-tight text-white md:text-5xl">

              Turn your data into

              <span className="block bg-gradient-to-r from-violet-400 to-rose-400 bg-clip-text text-transparent">

                intelligent decisions.

              </span>

            </h2>

            <p className="mt-5 max-w-lg text-sm leading-7 text-slate-400">

              Understand complex datasets, discover
              meaningful patterns and explore verified
              analytical results in one unified workspace.

            </p>

            <div className="mt-7 flex flex-wrap gap-3">

              <button
                onClick={() =>
                  onNavigate(
                    activeDataset
                      ? 'AI Chat'
                      : 'Data Hub'
                  )
                }
                className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-medium text-white hover:bg-violet-500"
              >

                {activeDataset
                  ? <Sparkles size={17} />
                  : <UploadCloud size={17} />}

                {activeDataset
                  ? 'Start exploring'
                  : 'Upload a dataset'}

                <ArrowUpRight size={15} />

              </button>

              <button
                onClick={() =>
                  onNavigate('Data Hub')
                }
                className="rounded-xl border border-white/10 px-5 py-3 text-sm text-slate-300 hover:bg-white/5"
              >

                Data Hub

              </button>

            </div>
          </div>

          {/* REAL 3D INTELLIGENCE CORE */}

          <div className="relative flex min-h-[300px] flex-col items-center justify-center">

            <div className="h-[300px] w-full max-w-[450px]">

              {showAnimation ? (
                <CoreErrorBoundary>
                  <Suspense fallback={<StaticCore />}>
                    <IntelligenceCore />
                  </Suspense>
                </CoreErrorBoundary>
              ) : (
                <StaticCore />
              )}

            </div>

            <div className="mb-5 flex items-center gap-3">

              <span className="text-[10px] uppercase tracking-[0.25em] text-slate-500">

                Eclipse intelligence core

              </span>

              {!reducedMotion && (
                <button
                  onClick={() =>
                    setAnimationEnabled(
                      (value) => !value
                    )
                  }
                  className="rounded-md border border-white/10 px-2 py-1 text-[10px] text-slate-400 hover:text-white"
                >
                  {animationEnabled
                    ? 'Pause 3D'
                    : 'Enable 3D'}
                </button>
              )}

            </div>
          </div>
        </div>
      </div>

      {/* SUMMARY METRICS */}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {metrics.map((metric, index) => (
          <motion.div
            key={metric.label}
            initial={
              reducedMotion
                ? false
                : { opacity: 0, y: 8 }
            }
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.3,
              delay: index * 0.05,
            }}
            className="rounded-2xl border border-white/10 bg-[#13141c] p-5"
          >

            <div className="flex items-center justify-between gap-3">

              <span className="text-xs text-slate-400">

                {metric.label}

              </span>

              <metric.icon
                size={20}
                style={{ color: metric.color }}
              />

            </div>

            <div className="mt-4 text-3xl font-semibold tracking-tight text-white">

              {metric.value}

            </div>

            <p className="mt-2 text-xs leading-5 text-slate-500">

              {metric.detail}

            </p>

          </motion.div>
        ))}

      </div>

      {/* SYSTEM STATUS AND DATASET SUMMARY */}

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">

        <section className="rounded-2xl border border-white/10 bg-[#13141c] p-5">

          <div className="mb-5 flex items-center justify-between gap-3">

            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">

              <FileSpreadsheet
                size={18}
                className="text-violet-400"
              />

              Active Dataset

            </h2>

            <button
              onClick={() => onNavigate('Data Hub')}
              className="text-xs text-violet-400 hover:text-violet-300"
            >

              Manage dataset

            </button>

          </div>

          {activeDataset ? (
            <>
              <div className="rounded-xl border border-white/5 bg-black/15 p-4">

                <div className="flex items-start gap-3">

                  <div className="rounded-xl bg-violet-500/10 p-3">

                    <Database
                      size={24}
                      className="text-violet-400"
                    />

                  </div>

                  <div className="min-w-0 flex-1">

                    <h3 className="break-all text-base font-medium text-white">

                      {activeDataset.filename}

                    </h3>

                    <p className="mt-1 text-xs text-slate-400">

                      {formatBytes(
                        activeDataset.file_size_bytes
                      )}

                      {' · '}

                      {formatNumber(activeDataset.rows)}

                      {' records'}

                    </p>

                    <span className="mt-3 inline-block rounded-md bg-violet-500/10 px-2 py-1 text-xs text-violet-300">

                      {currentDashboard?.domain ||
                        activeDataset.domain ||
                        'General dataset'}

                    </span>

                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">

                <div className="rounded-xl bg-white/[0.025] p-3">

                  <p className="text-xs text-slate-500">

                    Domain confidence

                  </p>

                  <p className="mt-2 text-sm font-medium capitalize text-white">

                    {currentDashboard
                      ?.domain_confidence || '—'}

                  </p>

                </div>

                <div className="rounded-xl bg-white/[0.025] p-3">

                  <p className="text-xs text-slate-500">

                    Duplicates removed

                  </p>

                  <p className="mt-2 text-sm font-medium text-white">

                    {formatNumber(
                      currentQuality?.duplicates_removed
                    )}

                  </p>

                </div>

              </div>

              {currentQuality
                ?.original_data_preserved === true && (
                <div className="mt-4 flex items-center gap-2 text-xs text-emerald-400">

                  <CheckCircle2 size={15} />

                  Original dataset preserved

                </div>
              )}
            </>
          ) : (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center">

              <UploadCloud
                size={32}
                className="text-slate-500"
              />

              <p className="text-sm text-slate-400">

                No dataset selected

              </p>

              <button
                onClick={() =>
                  onNavigate('Data Hub')
                }
                className="text-xs text-violet-400"
              >

                Upload or select a dataset

              </button>

            </div>
          )}
        </section>

        {/* LIVE SYSTEM MONITOR */}

        <section className="rounded-2xl border border-white/10 bg-[#13141c] p-5">

          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-white">

            <Server
              size={18}
              className="text-violet-400"
            />

            System Monitor

          </h2>

          <StatusIndicator
            label="FastAPI backend"
            state={backendStatus}
            value={
              backendStatus === 'online'
                ? 'Online'
                : backendStatus === 'checking'
                  ? 'Checking'
                  : 'Unavailable'
            }
          />

          <StatusIndicator
            label="Local AI provider"
            state={
              aiOnline
                ? 'online'
                : 'unavailable'
            }
            value={
              aiOnline
                ? aiStatus?.provider || 'Online'
                : 'Unavailable'
            }
          />

          <StatusIndicator
            label="SQL analytical engine"
            state={sqlStatus}
            value={
              sqlStatus === 'online'
                ? 'Read-only available'
                : sqlStatus === 'checking'
                  ? 'Checking'
                  : 'Unavailable'
            }
          />

          <div className="mt-4 rounded-xl border border-white/5 bg-black/15 p-4">

            <div className="flex items-center gap-3">

              <Cpu
                size={22}
                className="text-violet-400"
              />

              <div className="min-w-0">

                <p className="text-xs text-slate-500">

                  Active AI model

                </p>

                <p className="mt-1 break-all text-sm font-medium text-white">

                  {aiStatus?.model || 'Not available'}

                </p>

              </div>

            </div>

          </div>

          <p className="mt-4 text-[11px] text-slate-500">

            {lastChecked
              ? `Last checked at ${lastChecked}`
              : 'Checking system services...'}

            {' · Refreshes every 30 seconds'}

          </p>

        </section>
      </div>

      {/* DATASET LOADING AND ERRORS */}

      {loading && (
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#13141c] p-4 text-sm text-slate-400">

          <LoaderCircle
            size={19}
            className="animate-spin text-violet-400"
          />

          Retrieving dataset intelligence...

        </div>
      )}

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-500/20 bg-red-500/5 p-4">

          <CircleAlert
            size={19}
            className="shrink-0 text-red-400"
          />

          <div>
            <p className="text-sm text-red-300">

              Unable to retrieve dataset intelligence

            </p>

            <p className="mt-2 text-xs leading-6 text-red-200">

              {error}

            </p>

            <button
              onClick={() => onNavigate('Data Hub')}
              className="mt-3 text-xs text-violet-300"
            >

              Open Data Hub

            </button>
          </div>

        </div>
      )}

      {/* DOMAIN-SPECIFIC METRICS */}

      {currentDashboard && (
        <section>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">

            <div>

              <h2 className="flex items-center gap-2 text-lg font-semibold text-white">

                <TrendingUp
                  size={20}
                  className="text-violet-400"
                />

                {currentDashboard.dashboard_title}

              </h2>

              <p className="mt-1 text-xs text-slate-500">

                Automatically generated dataset metrics

              </p>

            </div>

            <button
              onClick={() =>
                onNavigate('Analytics')
              }
              className="flex items-center gap-2 text-xs text-violet-400"
            >

              Full analytics

              <ArrowUpRight size={15} />

            </button>

          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">

            {currentDashboard.kpis
              .slice(0, 6)
              .map((kpi) => (
                <div
                  key={kpi.id}
                  className="rounded-xl border border-white/10 bg-[#13141c] p-5"
                >

                  <p className="text-xs leading-5 text-slate-400">

                    {kpi.label}

                  </p>

                  <p className="mt-3 break-all text-2xl font-semibold text-white">

                    {formatNumber(kpi.value)}

                  </p>

                  {kpi.source_column && (
                    <p className="mt-3 break-all text-[11px] text-slate-500">

                      Source: {kpi.source_column}

                    </p>
                  )}

                </div>
              ))}

          </div>

        </section>
      )}

      {/* DATA INSIGHTS */}

      {!!currentDashboard?.insights?.length && (
        <section>

          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-white">

            <Sparkles
              size={20}
              className="text-violet-400"
            />

            Intelligent Insights

          </h2>

          <div className="grid gap-4 lg:grid-cols-2">

            {currentDashboard.insights.map(
              (insight) => (
                <article
                  key={insight.id}
                  className="rounded-2xl border border-violet-500/15 bg-gradient-to-br from-violet-500/[0.07] to-[#13141c] p-5"
                >

                  <div className="flex items-start gap-3">

                    <TrendingUp
                      size={20}
                      className="shrink-0 text-violet-400"
                    />

                    <div>

                      <h3 className="text-sm font-medium text-white">

                        {insight.title}

                      </h3>

                      <p className="mt-3 text-sm leading-7 text-slate-400">

                        {insight.message}

                      </p>

                      {!!insight.source_columns?.length && (
                        <p className="mt-3 text-[11px] text-slate-500">

                          Source: {
                            insight.source_columns.join(', ')
                          }

                        </p>
                      )}

                    </div>

                  </div>

                </article>
              )
            )}

          </div>

        </section>
      )}

      {/* QUICK ACCESS */}

      <section>

        <h2 className="mb-4 text-lg font-semibold text-white">

          Quick Access

        </h2>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">

          {actions.map((action) => (
            <motion.button
              key={action.workspace}
              whileHover={
                reducedMotion
                  ? undefined
                  : { y: -3 }
              }
              onClick={() =>
                onNavigate(action.workspace)
              }
              className="group rounded-2xl border border-white/10 bg-[#13141c] p-5 text-left transition-colors hover:border-violet-500/30"
            >

              <div className="flex items-center justify-between">

                <div
                  className="rounded-xl p-3"
                  style={{
                    backgroundColor:
                      `${action.color}15`,
                  }}
                >

                  <action.icon
                    size={23}
                    style={{ color: action.color }}
                  />

                </div>

                <ArrowUpRight
                  size={17}
                  className="text-slate-600 group-hover:text-violet-400"
                />

              </div>

              <h3 className="mt-4 text-sm font-semibold text-white">

                {action.title}

              </h3>

              <p className="mt-2 text-xs leading-6 text-slate-400">

                {action.description}

              </p>

            </motion.button>
          ))}

        </div>

      </section>

      {/* SMART QUESTIONS */}

      {!!currentDashboard
        ?.suggested_questions?.length && (
        <section className="rounded-2xl border border-white/10 bg-[#13141c] p-5">

          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">

            <BrainCircuit
              size={20}
              className="text-violet-400"
            />

            Suggested Questions

          </h2>

          <p className="mt-2 text-xs text-slate-500">

            Personalized to your active dataset.

          </p>

          <div className="mt-5 grid gap-3 lg:grid-cols-2">

            {currentDashboard.suggested_questions.map(
              (question) => (
                <button
                  key={question}
                  onClick={() =>
                    onAskQuestion(question)
                  }
                  className="flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-black/15 p-4 text-left text-xs leading-6 text-slate-300 hover:border-violet-500/30 hover:bg-violet-500/5"
                >

                  {question}

                  <ArrowUpRight
                    size={15}
                    className="shrink-0 text-violet-400"
                  />

                </button>
              )
            )}

          </div>

        </section>
      )}

      {/* WORKSPACE FOOTER */}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/5 py-4">

        <span className="flex items-center gap-2 text-xs text-slate-500">

          <ShieldCheck
            size={15}
            className="text-emerald-400"
          />

          Local data processing · Read-only analytics

        </span>

        <span className="text-xs text-slate-500">

          Eclipse AI · Universal Data Intelligence

        </span>

      </footer>

    </section>
  )
}
