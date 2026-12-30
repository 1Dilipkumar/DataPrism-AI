
import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 420000,
  headers: {
    Accept: 'application/json',
  },
})

// --------------------------------------------------
// TYPE DEFINITIONS
// --------------------------------------------------

export type DataValue = string | number | boolean | null

export interface Dataset {
  dataset_id: string
  filename: string
  domain: string
  rows: number
  columns: number
  status: string
  created_at: string
  file_size_bytes: number
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface QueryResult {
  status: string
  sql: string
  columns: string[]
  rows: DataValue[][]
  returned_rows: number
  truncated: boolean
  execution_time_ms: number
}

export interface ChatResponse {
  dataset_id: string | null
  question: string
  status: string
  intent: string
  answer: string
  sql: string | null
  result: QueryResult | null
  model: string
  engine?: string
  models_used?: string[]
  models_attempted?: string[]
  repair_attempts: number
}

export interface AIStatus {
  provider: string
  model: string
  status: string
  available_models: string[]
  advanced_model?: string
  advanced_available?: boolean
  fallback_model?: string
  context_size?: number
}

export interface DataPreview {
  columns: string[]
  rows: DataValue[][]
  total_rows: number
  preview_rows: number
}

export interface KPI {
  id: string
  label: string
  value: number | null
  source_column: string | null
  calculation: string
}

export interface Dashboard {
  dataset_name: string
  domain: string
  dashboard_title: string
  domain_confidence: string
  kpis: KPI[]
  charts: Record<string, unknown>[]
  filters: Record<string, unknown>[]
  suggested_questions: string[]
  overview: Record<string, unknown>
  warnings: string[]
  requires_domain_confirmation: boolean
}

export interface UploadResponse extends Dataset {
  context: Record<string, unknown>
  cleaning_report: Record<string, unknown>
  dashboard: Dashboard
  preview: DataPreview
}

// --------------------------------------------------
// SYSTEM STATUS
// --------------------------------------------------

export async function getHealth() {
  const response = await api.get('/health')
  return response.data
}

export async function getAIStatus(): Promise<AIStatus> {
  const response = await api.get<AIStatus>('/ai/status')
  return response.data
}

// --------------------------------------------------
// DATASET MANAGEMENT
// --------------------------------------------------

export async function uploadDataset(
  file: File,
  removeDuplicates = false,
  normalizeMissingTokens = false,
  onProgress?: (progress: number) => void,
): Promise<UploadResponse> {
  const formData = new FormData()

  formData.append('file', file)

  formData.append(
    'remove_duplicates',
    String(removeDuplicates),
  )

  formData.append(
    'normalize_missing_tokens',
    String(normalizeMissingTokens),
  )

  const response = await api.post<UploadResponse>(
    '/datasets/upload',
    formData,
    {
      onUploadProgress: (event) => {
        if (event.total && onProgress) {
          onProgress(
            Math.round(
              (event.loaded / event.total) * 100,
            ),
          )
        }
      },
    },
  )

  return response.data
}

export async function getDatasets() {
  const response = await api.get('/datasets')
  return response.data
}

export async function getDataset(
  datasetId: string,
): Promise<Dataset> {
  const response = await api.get<Dataset>(
    `/datasets/${encodeURIComponent(datasetId)}`,
  )

  return response.data
}

export async function deleteDataset(datasetId: string) {
  const response = await api.delete(
    `/datasets/${encodeURIComponent(datasetId)}`,
  )

  return response.data
}

// --------------------------------------------------
// DATASET INTELLIGENCE
// --------------------------------------------------

export async function getSchema(datasetId: string) {
  const response = await api.get(
    `/datasets/${encodeURIComponent(datasetId)}/schema`,
  )

  return response.data
}

export async function getDataQuality(datasetId: string) {
  const response = await api.get(
    `/datasets/${encodeURIComponent(datasetId)}/quality`,
  )

  return response.data
}

export async function getDashboard(
  datasetId: string,
): Promise<Dashboard> {
  const response = await api.get<Dashboard>(
    `/datasets/${encodeURIComponent(datasetId)}/dashboard`,
  )

  return response.data
}

export async function getPreview(
  datasetId: string,
  version: 'raw' | 'cleaned' = 'cleaned',
  limit = 50,
): Promise<DataPreview> {
  const response = await api.get<DataPreview>(
    `/datasets/${encodeURIComponent(datasetId)}/preview`,
    {
      params: {
        version,
        limit,
      },
    },
  )

  return response.data
}

// --------------------------------------------------
// CONVERSATIONAL INTELLIGENCE
// --------------------------------------------------

export async function sendMessage(
  question: string,
  datasetId: string | null = null,
  history: ChatMessage[] = [],
): Promise<ChatResponse> {
  const response = await api.post<ChatResponse>(
    '/chat',
    {
      question,
      dataset_id: datasetId,
      history: history.slice(-6).map((message) => ({
        role: message.role,
        content: message.content.slice(0, 1500),
      })),
    },
  )

  return response.data
}

// --------------------------------------------------
// ERROR HANDLING
// --------------------------------------------------

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail

    if (typeof detail === 'string') {
      return detail
    }

    if (error.code === 'ECONNABORTED') {
      return (
        'The request timed out. ' +
        'Please try again with a simpler question.'
      )
    }

    if (!error.response) {
      return (
        'Unable to connect to the DataPrism AI backend. ' +
        'Please check whether the FastAPI server is running.'
      )
    }

    return `Request failed (${error.response.status}).`
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'An unexpected error occurred.'
}

export default api

// ==================================================
// PERSISTENT CONVERSATION MANAGEMENT
// ==================================================

export interface SavedConversationMessage
  extends ChatMessage {

  message_id: string
  conversation_id: string
  position: number
  created_at: string
  response: ChatResponse | null
}

export interface ConversationSummary {

  conversation_id: string
  title: string
  dataset_id: string | null
  dataset_name: string | null
  created_at: string
  updated_at: string
  message_count: number
}

export interface SavedConversation
  extends ConversationSummary {

  messages: SavedConversationMessage[]
}

export interface ConversationLibrary {

  status: string
  conversations: ConversationSummary[]
  total: number
}

export interface PersistentChatResponse
  extends ChatResponse {

  conversation_id: string
  conversation_title: string
  message_count: number
  saved: boolean
}

export interface ConversationStorageStatus {

  status: string
  engine: string
  persistent: boolean
  conversation_count: number
  message_count: number
  maximum_conversations: number
  maximum_messages_per_conversation: number
  storage_bytes: number
  target_database_limit_bytes: number
  local_processing: boolean
}


// ==================================================
// CONVERSATION LIBRARY
// ==================================================

export async function getConversations(
  signal?: AbortSignal,
): Promise<ConversationLibrary> {

  const response = await api.get<ConversationLibrary>(
    '/conversations',
    {
      signal,
      timeout: 15000,
    },
  )

  return response.data
}


// ==================================================
// CREATE CONVERSATION
// ==================================================

export async function createConversation(
  datasetId: string | null = null,
  title = 'New conversation',
): Promise<SavedConversation> {

  const response = await api.post<SavedConversation>(
    '/conversations',
    {
      dataset_id: datasetId,
      title,
    },
    {
      timeout: 30000,
    },
  )

  return response.data
}


// ==================================================
// RESTORE SAVED CONVERSATION
// ==================================================

export async function getConversation(
  conversationId: string,
  signal?: AbortSignal,
): Promise<SavedConversation> {

  const response = await api.get<SavedConversation>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      signal,
      timeout: 30000,
    },
  )

  return response.data
}


// ==================================================
// SEND PERSISTENT AI MESSAGE
// ==================================================

export async function sendConversationMessage(
  conversationId: string,
  question: string,
): Promise<PersistentChatResponse> {

  const response = await api.post<PersistentChatResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      question,
    },
    {
      timeout: 420000,
    },
  )

  return response.data
}


// ==================================================
// RENAME CONVERSATION
// ==================================================

export async function renameConversation(
  conversationId: string,
  title: string,
) {

  const response = await api.patch<{
    conversation_id: string
    title: string
    status: string
  }>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      title,
    },
    {
      timeout: 15000,
    },
  )

  return response.data
}


// ==================================================
// DELETE CONVERSATION
// ==================================================

export async function deleteConversation(
  conversationId: string,
) {

  const response = await api.delete<{
    conversation_id: string
    status: string
  }>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      timeout: 15000,
    },
  )

  return response.data
}


// ==================================================
// CONVERSATION STORAGE INFORMATION
// ==================================================

export async function getConversationStorageStatus(
  signal?: AbortSignal,
): Promise<ConversationStorageStatus> {

  const response =
    await api.get<ConversationStorageStatus>(
      '/conversations/status',
      {
        signal,
        timeout: 15000,
      },
    )

  return response.data
}


// ==================================================
// PERSISTENT DATASET STORAGE INFORMATION
// ==================================================

export interface DatasetStorageStatus {

  status: string
  storage_mode: string
  storage_version: number
  dataset_count: number
  maximum_datasets: number
  used_bytes: number
  maximum_storage_bytes: number
  free_disk_bytes: number
  cached_datasets: number
  maximum_cached_datasets: number
  strategy: string
  persistent_storage_enabled: boolean
  original_data_preserved: boolean
  external_storage_required: boolean
  local_processing: boolean
}

export async function getDatasetStorageStatus(
  signal?: AbortSignal,
): Promise<DatasetStorageStatus> {

  const response = await api.get<DatasetStorageStatus>(
    '/storage/status',
    {
      signal,
      timeout: 15000,
    },
  )

  return response.data
}


// ==================================================
// RELEASE DATASET MEMORY CACHE
// ==================================================

export async function clearDatasetCache() {

  const response = await api.post<{
    status: string
    released_datasets: number
    persistent_data_preserved: boolean
    message: string
  }>(
    '/storage/cache/clear',
    {},
    {
      timeout: 15000,
    },
  )

  return response.data
}

