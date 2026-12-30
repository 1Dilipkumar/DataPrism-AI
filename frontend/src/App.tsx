import { lazy as prismLazy, Suspense as PrismSuspense } from 'react'
const PrismLogo = prismLazy(() => import('./components/PrismLogo'))

import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { FormEvent } from 'react'
import { motion } from 'motion/react'

import {
  LayoutDashboard,
  Database,
  ShieldCheck,
  ChartNoAxesCombined,
  MessagesSquare,
  Code2,
  TrendingUp,
  FileText,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Bell,
  ChevronDown,
  ArrowUp,
  Sparkles,
  Paperclip,
  Plus,
  LoaderCircle,
  CircleAlert,
} from 'lucide-react'

import {
  getAIStatus,
  getDataset,
  getConversations,
  createConversation,
  getConversation,
  sendConversationMessage,
  renameConversation,
  deleteConversation,
  getErrorMessage,
} from './api'

import type {
  AIStatus,
  ChatMessage,
  ChatResponse,
  ConversationSummary,
  Dataset,
} from './api'


import ConversationHistory from './components/ConversationHistory'

import './App.css'


// ==================================================
// ON-DEMAND WORKSPACE LOADING
// ==================================================

const Overview = lazy(
  () => import('./components/Overview')
)

const DataHub = lazy(
  () => import('./components/DataHub')
)

const DataQuality = lazy(
  () => import('./components/DataQuality')
)

const Analytics = lazy(
  () => import('./components/Analytics')
)

const SQLStudio = lazy(
  () => import('./components/SQLStudio')
)

const Predictive = lazy(
  () => import('./components/Predictive')
)

const Reports = lazy(
  () => import('./components/Reports')
)

const SettingsWorkspace = lazy(
  () => import('./components/Settings')
)

const QueryResults = lazy(
  () => import('./components/QueryResults')
)

const QueryChart = lazy(
  () => import('./components/QueryChart')
)


// ==================================================
// WORKSPACE LOADING EXPERIENCE
// ==================================================

function WorkspaceLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-5 p-8"
    >

      <div className="relative flex h-20 w-20 items-center justify-center">

        <div className="absolute inset-0 rounded-full border border-violet-500/20" />

        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-violet-500 border-r-rose-500" />

        <Sparkles
          size={28}
          className="text-violet-400"
        />

      </div>

      <div className="text-center">

        <p className="text-sm font-medium text-white">
          Preparing your workspace
        </p>

        <p className="mt-2 text-xs text-slate-400">
          Loading DataPrism intelligence modules...
        </p>

      </div>

    </div>
  )
}



// Main workspace navigation

const navigation = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Data Hub', icon: Database },
  { name: 'Data Quality', icon: ShieldCheck },
  { name: 'Analytics', icon: ChartNoAxesCombined },
  { name: 'AI Chat', icon: MessagesSquare },
  { name: 'SQL Studio', icon: Code2 },
  { name: 'Predictive', icon: TrendingUp },
  { name: 'Reports', icon: FileText },
  { name: 'Settings', icon: Settings },
]


// Suggested conversation starters

const suggestions = [
  {
    title: 'Explore your data',
    description: 'Discover patterns and relationships',
    prompt: 'How can you help me?',
    icon: Database,
  },
  {
    title: 'Analyze performance',
    description: 'Understand important metrics',
    prompt: 'What can you do?',
    icon: ChartNoAxesCombined,
  },
  {
    title: 'Discover insights',
    description: 'Turn information into intelligence',
    prompt: 'Summarize my dataset',
    icon: Sparkles,
  },
  {
    title: 'Check data quality',
    description: 'Identify issues in your dataset',
    prompt: 'What data quality issues are present?',
    icon: ShieldCheck,
  },
]


interface ConversationItem extends ChatMessage {
  response?: ChatResponse
}

function getResponseAttribution(response?: ChatResponse): string | null {
  if (!response) return null

  if (response.engine === 'deterministic') {
    return 'Deterministic Engine'
  }

  if (response.engine === 'provider_error') {
    return 'AI provider error'
  }

  const models = Array.isArray(response.models_used)
    ? [...new Set(response.models_used.filter(
        (model) => typeof model === 'string' && model.trim()
      ))]
    : []

  if (models.length > 0) {
    return models.join(' + ')
  }

  if (
    response.engine === 'llm_assisted' &&
    typeof response.model === 'string' &&
    response.model.trim()
  ) {
    return response.model
  }

  return null
}



// DataPrism AI animated brand identity

function PrismBrandLogo({ active = false }: { active?: boolean }) {
  return (
    <PrismSuspense fallback={<img src="/favicon.svg" alt="DataPrism AI" width={42} height={42} />}>
      <PrismLogo compact active={active} />
    </PrismSuspense>
  )
}

function PrismIntelligenceCore({ active = false }: { active?: boolean }) {
  return (
    <PrismSuspense fallback={<img src="/favicon.svg" alt="DataPrism AI" width={120} height={120} />}>
      <PrismLogo active={active} />
    </PrismSuspense>
  )
}


// Main DataPrism AI application

function DataPrismApplication() {

  const [workspace, setWorkspace] = useState('Overview')

  const [collapsed, setCollapsed] = useState(false)

  const [aiStatus, setAIStatus] =
    useState<AIStatus | null>(null)

  const [messages, setMessages] =
    useState<ConversationItem[]>([])

  const [question, setQuestion] = useState('')

  const [loading, setLoading] = useState(false)

  const [error, setError] = useState('')

  const [activeDataset, setActiveDataset] =
    useState<Dataset | null>(null)

  const [conversations, setConversations] =
    useState<ConversationSummary[]>([])

  const [activeConversationId, setActiveConversationId] =
    useState<string | null>(null)

  const [historyLoading, setHistoryLoading] =
    useState(false)

  const [historyError, setHistoryError] =
    useState('')

  const [restoring, setRestoring] =
    useState(true)

  const [datasetUnavailable, setDatasetUnavailable] =
    useState(false)

  const operationRef = useRef(false)

  const conversationKey =
    'eclipse-active-conversation-v1'

  const datasetKey =
    'eclipse-active-dataset-v1'

  function remember(key: string, value: string | null) {
    try {
      if (value) {
        localStorage.setItem(key, value)
      } else {
        localStorage.removeItem(key)
      }
    } catch {
      // Backend persistence remains available.
    }
  }

  function recall(key: string) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  async function refreshConversations() {

    setHistoryLoading(true)
    setHistoryError('')

    try {

      const library = await getConversations()

      setConversations(library.conversations)

    } catch (requestError) {

      setHistoryError(
        getErrorMessage(requestError)
      )

    } finally {

      setHistoryLoading(false)
    }
  }

  function resetConversation() {

    setActiveConversationId(null)
    setMessages([])
    setQuestion('')
    setError('')
    setDatasetUnavailable(false)

    remember(conversationKey, null)

    followLatestRef.current = true
  }

  function handleNewChat() {

    if (loading || restoring || operationRef.current) return

    resetConversation()

    setWorkspace('AI Chat')

    window.scrollTo({
      top: 0,
      behavior: 'instant',
    })
  }

  async function restoreConversation(identifier: string) {

    const conversation =
      await getConversation(identifier)

    let dataset: Dataset | null = null
    let unavailable = false

    if (conversation.dataset_id) {

      try {

        dataset = await getDataset(
          conversation.dataset_id
        )

      } catch (requestError) {

        const status = (
          requestError as {
            response?: { status?: number }
          }
        )?.response?.status

        if (status !== 404) throw requestError

        unavailable = true
      }
    }

    setActiveDataset(dataset)

    setActiveConversationId(
      conversation.conversation_id
    )

    setMessages(
      conversation.messages.map((message) => ({
        role: message.role,
        content: message.content,
        response: message.response ?? undefined,
      }))
    )

    setDatasetUnavailable(unavailable)
    setQuestion('')

    setError(
      unavailable
        ? 'The associated dataset is no longer available. Saved results remain accessible.'
        : ''
    )

    remember(
      conversationKey,
      conversation.conversation_id,
    )

    remember(
      datasetKey,
      dataset?.dataset_id ?? null,
    )

    followLatestRef.current = true

    setWorkspace('AI Chat')
  }

  async function handleOpenConversation(identifier: string) {

    if (loading || restoring || operationRef.current) return

    operationRef.current = true
    setRestoring(true)
    setHistoryError('')

    try {

      await restoreConversation(identifier)

    } catch (requestError) {

      setHistoryError(
        getErrorMessage(requestError)
      )

    } finally {

      operationRef.current = false
      setRestoring(false)
    }
  }

  async function handleRenameConversation(
    identifier: string,
    title: string,
  ) {

    if (operationRef.current || loading || restoring) {
      throw new Error('Please wait for the current operation.')
    }

    operationRef.current = true
    setRestoring(true)

    try {

      await renameConversation(identifier, title)

      await refreshConversations()

    } catch (requestError) {

      throw new Error(
        getErrorMessage(requestError)
      )

    } finally {

      operationRef.current = false
      setRestoring(false)
    }
  }

  async function handleDeleteConversation(identifier: string) {

    if (operationRef.current || loading || restoring) {
      throw new Error('Please wait for the current operation.')
    }

    operationRef.current = true
    setRestoring(true)

    try {

      await deleteConversation(identifier)

      if (identifier === activeConversationId) {
        resetConversation()
      }

      await refreshConversations()

    } catch (requestError) {

      throw new Error(
        getErrorMessage(requestError)
      )

    } finally {

      operationRef.current = false
      setRestoring(false)
    }
  }

  useEffect(() => {

    let cancelled = false

    async function initializeSession() {

      try {

        await refreshConversations()

        if (cancelled) return

        const savedConversation =
          recall(conversationKey)

        const savedDataset =
          recall(datasetKey)

        if (savedConversation) {

          try {

            await restoreConversation(
              savedConversation
            )

            return

          } catch (requestError) {

            const status = (
              requestError as {
                response?: { status?: number }
              }
            )?.response?.status

            if (status !== 404) throw requestError

            remember(conversationKey, null)
          }
        }

        if (savedDataset) {

          try {

            const dataset =
              await getDataset(savedDataset)

            if (!cancelled) {
              setActiveDataset(dataset)
            }

          } catch (requestError) {

            const status = (
              requestError as {
                response?: { status?: number }
              }
            )?.response?.status

            if (status !== 404) throw requestError

            remember(datasetKey, null)
          }
        }

      } catch (requestError) {

        if (!cancelled) {
          setHistoryError(
            getErrorMessage(requestError)
          )
        }

      } finally {

        if (!cancelled) {
          setRestoring(false)
        }
      }
    }

    void initializeSession()

    return () => {
      cancelled = true
    }

  }, [])
    // Intelligent conversation scrolling

const chatContentRef = useRef<HTMLDivElement>(null)

const followLatestRef = useRef(true)

useEffect(() => {

  if (workspace !== 'AI Chat') return

  const content = chatContentRef.current

  if (!content) return

  function handleScroll() {

    const distanceFromBottom =
      document.documentElement.scrollHeight -
      window.scrollY -
      window.innerHeight

    followLatestRef.current =
      distanceFromBottom <= 120

  }

  function followLatest() {

    if (!followLatestRef.current) return

    window.scrollTo({
      top: document.documentElement.scrollHeight,
      behavior: 'instant',
    })

  }

  window.addEventListener(
    'scroll',
    handleScroll,
    { passive: true }
  )

  const observer = new ResizeObserver(() => {

    if (messages.length > 0) {
      followLatest()
    }

  })

  observer.observe(content)

  const frame = window.requestAnimationFrame(() => {

    if (messages.length > 0) {
      followLatest()
    }

  })

  return () => {

    observer.disconnect()

    window.cancelAnimationFrame(frame)

    window.removeEventListener(
      'scroll',
      handleScroll
    )

  }

}, [workspace, messages.length, loading, error])


  // Active dataset management

  function handleDatasetSelect(dataset: Dataset | null) {

    if (loading || restoring || operationRef.current) return

    if (
      dataset?.dataset_id !== activeDataset?.dataset_id
      || datasetUnavailable
    ) {
      resetConversation()
    }

    setActiveDataset(dataset)

    remember(
      datasetKey,
      dataset?.dataset_id ?? null,
    )
  }


  // Monitor the local AI provider

  useEffect(() => {

    let active = true

    async function refreshStatus() {

      try {

        const status = await getAIStatus()

        if (active) {
          setAIStatus(status)
        }

      } catch {

        if (active) {
          setAIStatus(null)
        }

      }

    }

    void refreshStatus()

    const interval = window.setInterval(
      refreshStatus,
      30000,
    )

    return () => {

      active = false

      window.clearInterval(interval)

    }

  }, [])


  // Dataset-aware conversational intelligence

  async function handleSend(value: string) {

    const text = value.trim()

    if (
      !text ||
      loading ||
      restoring ||
      operationRef.current ||
      datasetUnavailable
    ) return

    operationRef.current = true

    followLatestRef.current = true

    const previousMessages = messages

    let identifier = activeConversationId

    setMessages([
      ...previousMessages,
      {
        role: 'user',
        content: text,
      },
    ])

    setQuestion('')
    setError('')
    setLoading(true)

    try {

      if (!identifier) {

        const conversation =
          await createConversation(
            activeDataset?.dataset_id ?? null,
          )

        identifier =
          conversation.conversation_id

        setActiveConversationId(identifier)

        remember(conversationKey, identifier)
      }

      const response =
        await sendConversationMessage(
          identifier,
          text,
        )

      setMessages([
        ...previousMessages,
        {
          role: 'user',
          content: text,
        },
        {
          role: 'assistant',
          content: response.answer,
          response,
        },
      ])

      await refreshConversations()

    } catch (requestError) {

      let recovered = false

      if (identifier) {

        try {

          const saved =
            await getConversation(identifier)

          setMessages(
            saved.messages.map((message) => ({
              role: message.role,
              content: message.content,
              response: message.response ?? undefined,
            }))
          )

          recovered =
            saved.messages.length >=
              previousMessages.length + 2

        } catch {

          setMessages(previousMessages)
        }

      } else {

        setMessages(previousMessages)
      }

      if (!recovered) {

        setQuestion(text)

        setError(
          getErrorMessage(requestError)
        )
      }

      await refreshConversations()

    } finally {

      operationRef.current = false
      setLoading(false)
    }
  }


  // Handle chat form submission

  function handleSubmit(event: FormEvent) {

    event.preventDefault()

    void handleSend(question)

  }


  const online = aiStatus?.status === 'online'


  return (

    <div className="app-shell">

      {/* Main sidebar */}

      <aside
        className={`sidebar ${
          collapsed ? 'sidebar-collapsed' : ''
        }`}
      >

        {/* Brand identity */}

        <div className="brand">

          <PrismBrandLogo active={loading} />

          {!collapsed && (

            <div>

              <div className="brand-name">
                DataPrism<span> AI</span>
              </div>

              <div className="brand-caption">
                SEE BEYOND THE DATA
              </div>

            </div>

          )}

        </div>


        {/* Workspace navigation */}

        <div className="sidebar-section">

          {!collapsed && (
            <div className="section-label">
              WORKSPACE
            </div>
          )}

          <nav aria-label="Main navigation">

            {navigation.map((item) => {

              const Icon = item.icon

              return (

                <button
                  key={item.name}
                  title={item.name}
                  aria-current={
                    workspace === item.name
                      ? 'page'
                      : undefined
                  }
                  className={`nav-item ${
                    workspace === item.name
                      ? 'nav-active'
                      : ''
                  }`}
                  onClick={() =>
                    setWorkspace(item.name)
                  }
                >

                  <Icon size={19} />

                  {!collapsed && (
                    <span>{item.name}</span>
                  )}

                </button>

              )

            })}

          </nav>

        </div>


        {/* AI system status */}

        <div className="sidebar-bottom">

          {!collapsed && (

            <div className="system-card">

              <div className="system-title">

                <span
                  className={`status-dot ${
                    online ? 'online' : 'offline'
                  }`}
                />

                {online
                  ? 'Hybrid AI · Online'
                  : 'AI status unavailable'}

              </div>

              <div className="system-model">

                Adaptive model selection

              </div>

            </div>

          )}


          {/* Sidebar collapse control */}

          <button
            className="nav-item"
            onClick={() =>
              setCollapsed((previous) => !previous)
            }
            aria-label={
              collapsed
                ? 'Expand sidebar'
                : 'Collapse sidebar'
            }
          >

            {collapsed ? (

              <PanelLeftOpen size={19} />

            ) : (

              <PanelLeftClose size={19} />

            )}

            {!collapsed && <span>Collapse</span>}

          </button>

        </div>

      </aside>


      {/* Main application workspace */}

      <main className="main-workspace">

        {/* Top navigation bar */}

        <header className="topbar">

          <div className="breadcrumb">

            <span>Workspace</span>

            <span>/</span>

            <strong>{workspace}</strong>

          </div>


          <div className="topbar-actions">

            {/* Active dataset selector */}

            <button
              className="dataset-selector"
              onClick={() => setWorkspace('Data Hub')}
            >

              <Database size={16} />

              <span
                title={
                  activeDataset?.filename ??
                  'No dataset selected'
                }
                className="max-w-48 truncate"
              >

                {activeDataset?.filename ??
                  'No dataset selected'}

              </span>

              <ChevronDown size={14} />

            </button>


            {/* Notifications placeholder */}

            <button
              className="icon-button"
              title="Notifications — coming soon"
              disabled
            >

              <Bell size={19} />

            </button>


            {/* Local workspace profile */}

            <div
              className="profile-avatar"
              title="Local workspace"
            >

              E

            </div>

          </div>

        </header>


        {/* Data Hub workspace */}

        
{workspace === 'Overview' ? (
  <Overview
    activeDataset={activeDataset}
    aiStatus={aiStatus}
    onNavigate={(targetWorkspace) => {
      setWorkspace(targetWorkspace)
      window.scrollTo({ top: 0, behavior: 'instant' })
    }}
    onAskQuestion={(suggestedQuestion) => {
      setQuestion(suggestedQuestion)
      setWorkspace('AI Chat')
    }}
  />
) : workspace === 'Data Hub' ? (


          <DataHub
            activeDataset={activeDataset}
            onSelect={handleDatasetSelect}
            onOpenChat={() => setWorkspace('AI Chat')}
            disabled={loading || restoring}
          />


        
/* Data Quality workspace */

) : workspace === 'Data Quality' ? (

  <DataQuality
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
  />

/* Analytics workspace */
) : workspace === 'Analytics' ? (

  <Analytics
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
    onAskQuestion={(suggestedQuestion) => {
      setQuestion(suggestedQuestion)
      setWorkspace('AI Chat')
    }}
  />

/* AI Chat workspace */

) : workspace === 'SQL Studio' ? (
  <SQLStudio
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
  />
) : workspace === 'Predictive' ? (
  <Predictive
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
  />
) : workspace === 'Reports' ? (
  <Reports
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
  />
) : workspace === 'Settings' ? (
  <SettingsWorkspace
    activeDataset={activeDataset}
    onOpenDataHub={() => setWorkspace('Data Hub')}
  />
) : workspace === 'AI Chat' ? (



          <div className="flex min-w-0 flex-col items-start gap-3 p-3 lg:flex-row">

          <ConversationHistory
            conversations={conversations}
            activeConversationId={activeConversationId}
            loading={historyLoading}
            disabled={loading || restoring}
            error={historyError}
            onNewChat={handleNewChat}
            onSelect={(identifier) => {
              void handleOpenConversation(identifier)
            }}
            onRename={handleRenameConversation}
            onDelete={handleDeleteConversation}
            onRefresh={() => {
              void refreshConversations()
            }}
          />

          <section className="chat-workspace min-w-0 w-full flex-1">

            {/* Chat toolbar */}

            <div className="chat-toolbar">

              <div className="chat-heading">

                <Sparkles size={18} />

                <span>Intelligence Workspace</span>

                {restoring ? (
                  <span className="text-xs text-zinc-500">
                    Restoring...
                  </span>
                ) : activeConversationId ? (
                  <span className="text-xs text-emerald-400">
                    Local history
                  </span>
                ) : null}

              </div>

              
<button
  className="secondary-button"
  disabled={loading || restoring}
  onClick={handleNewChat}
>
  <Plus size={16} />
  New chat
</button>


            </div>


            {/* Chat content */}

            <div
  className="chat-content"
  ref={chatContentRef}
>

              {messages.length === 0 ? (

                <motion.div
                  className="welcome-screen"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                >

                  <div className="flex w-full items-center justify-center">
                    <PrismIntelligenceCore active={loading} />
                  </div>

                  <div className="welcome-eyebrow">

                    UNIVERSAL SEE BEYOND THE DATA

                  </div>

                  <h1>

                    Intelligence

                    <br />

                    <span>without limits.</span>

                  </h1>

                  <p className="welcome-description">

                    Transform complex data into clear,
                    actionable decisions.

                  </p>


                  {/* Active dataset information */}

                  {activeDataset && (

                    <div className="mx-auto mb-5 flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-400">

                      <Database size={16} />

                      <span className="max-w-64 truncate font-medium">
                        {activeDataset.filename}
                      </span>

                      <span className="text-zinc-400">
                        · {activeDataset.rows.toLocaleString()} rows
                        · {activeDataset.columns} columns
                      </span>

                    </div>

                  )}


                  {/* Conversation suggestions */}

                  <div className="suggestion-grid">

                    {suggestions.map((item) => {

                      const Icon = item.icon

                      return (

                        <motion.button
                          key={item.title}
                          className="suggestion-card"
                          whileHover={{ y: -3 }}
                          disabled={loading}
                          onClick={() =>
                            void handleSend(item.prompt)
                          }
                        >

                          <Icon size={21} />

                          <strong>{item.title}</strong>

                          <span>
                            {item.description}
                          </span>

                        </motion.button>

                      )

                    })}

                  </div>

                </motion.div>

              ) : (

                <div className="message-list">

                  {/* Conversation history */}

                  {messages.map((message, index) => (

                    <motion.article
                      key={index}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`message message-${message.role}`}
                    >

                      <div className="message-avatar">

                        {message.role === 'assistant' ? (

                          <PrismBrandLogo active={loading} />

                        ) : (

                          'You'

                        )}

                      </div>

                      <div className="message-body">

                        <div className="message-author">

                          {message.role === 'assistant'
                            ? 'DataPrism AI'
                            : 'You'}

                        </div>

                        <div className="message-text">

                          {message.content}

                        </div>

                        {message.role === 'assistant' &&
                          getResponseAttribution(message.response) && (
                            <div
                              className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium ${
                                message.response?.engine === 'deterministic'
                                  ? 'border-emerald-500/20 bg-emerald-500/5 text-emerald-400'
                                  : message.response?.engine === 'provider_error'
                                    ? 'border-amber-500/20 bg-amber-500/5 text-amber-400'
                                    : 'border-violet-500/20 bg-violet-500/5 text-violet-300'
                              }`}
                              title={
                                message.response?.models_attempted?.length
                                  ? `Models attempted: ${message.response.models_attempted.join(' → ')}`
                                  : undefined
                              }
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                                aria-hidden="true"
                              />
                              <span className="break-all">
                                {getResponseAttribution(message.response)}
                              </span>
                            </div>
                          )}

                          {/* Interactive analytical results */}

{message.response?.status === 'success' &&
  message.response.result && (

    <>

      <QueryChart
        result={message.response.result}
      />

      <QueryResults
        result={message.response.result}
      />

    </>

)}


                        {/* Generated SQL inspection */}

                        {message.response?.sql && (

                          <details className="sql-details">

                            <summary>

                              View generated SQL

                            </summary>

                            <pre>

                              {message.response.sql}

                            </pre>

                          </details>

                        )}

                      </div>

                    </motion.article>

                  ))}


                  {/* AI processing indicator */}

                  {loading && (

                    <div className="thinking">

                      <LoaderCircle
                        size={18}
                        className="animate-spin"
                      />

                      DataPrism is processing your request...

                    </div>

                  )}


                  {/* Conversation error feedback */}

                  {error && (

                    <div
                      className="error-message"
                      role="alert"
                    >

                      <CircleAlert size={18} />

                      {error}

                    </div>

                  )}

                </div>

              )}

            </div>


            {/* Chat input composer */}

            <div className="composer-wrapper">

              {error && messages.length === 0 && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-300"
                >
                  {error}
                </div>
              )}

              <form
                className="composer"
                onSubmit={handleSubmit}
              >

                <textarea
                  aria-label="Ask DataPrism AI"
                  placeholder={
                    activeDataset
                      ? `Ask about ${activeDataset.filename}...`
                      : 'Ask anything about your data...'
                  }
                  value={question}
                  disabled={
                    restoring || datasetUnavailable
                  }
                  maxLength={3000}
                  rows={2}
                  onChange={(event) =>
                    setQuestion(event.target.value)
                  }
                  onKeyDown={(event) => {

                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {

                      event.preventDefault()

                      void handleSend(question)

                    }

                  }}
                />


                <div className="composer-actions">

                  {/* Dataset attachment control */}

                  <button
                    type="button"
                    className="icon-button"
                    title="Open Data Hub"
                    onClick={() =>
                      setWorkspace('Data Hub')
                    }
                  >

                    <Paperclip size={19} />

                  </button>


                  {/* AI model indicator */}

                  <span className="composer-model">

                    Adaptive Intelligence

                  </span>


                  {/* Send message */}

                  <button
                    type="submit"
                    className="send-button"
                    aria-label="Send message"
                    disabled={
                      loading ||
                      restoring ||
                      datasetUnavailable ||
                      !question.trim()
                    }
                  >

                    {loading ? (

                      <LoaderCircle
                        size={20}
                        className="animate-spin"
                      />

                    ) : (

                      <ArrowUp size={21} />

                    )}

                  </button>

                </div>

              </form>


              <p className="composer-disclaimer">

                AI-generated analysis may contain errors.
                Verify important results.

              </p>

            </div>

          </section>
          </div>


        /* Remaining workspaces */

        ) : (

          <section className="workspace-placeholder">

            <div className="placeholder-icon">

              <Sparkles size={38} />

            </div>

            <h1>{workspace}</h1>

            <p>

              This workspace is currently under development.

            </p>

            <button
              className="secondary-button"
              onClick={() => setWorkspace('AI Chat')}
            >

              Return to AI Chat

            </button>

          </section>

        )}

      </main>

    </div>

  )

}


function App() {
  return (
    <Suspense fallback={<WorkspaceLoader />}>
      <DataPrismApplication />
    </Suspense>
  )
}

export default App

