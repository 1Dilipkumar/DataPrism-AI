
import { useMemo, useState } from 'react'

import {
  Plus,
  Search,
  MessagesSquare,
  Database,
  Pencil,
  Trash2,
  Check,
  X,
  RefreshCw,
  LoaderCircle,
  CircleAlert,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'

import type { ConversationSummary } from '../api'


// ==================================================
// COMPONENT PROPERTIES
// ==================================================

interface ConversationHistoryProps {

  conversations: ConversationSummary[]

  activeConversationId: string | null

  loading: boolean

  disabled: boolean

  error?: string

  onNewChat: () => void

  onSelect: (conversationId: string) => void

  onRename: (
    conversationId: string,
    title: string,
  ) => Promise<void>

  onDelete: (
    conversationId: string,
  ) => Promise<void>

  onRefresh: () => void
}


// ==================================================
// DATE FORMATTING
// ==================================================

function formatDate(value: string) {

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {

    return 'Unknown date'
  }

  const today = new Date()

  const yesterday = new Date()

  yesterday.setDate(
    today.getDate() - 1
  )

  if (
    date.toDateString() === today.toDateString()
  ) {

    return 'Today'
  }

  if (
    date.toDateString() === yesterday.toDateString()
  ) {

    return 'Yesterday'
  }

  return date.toLocaleDateString(
    undefined,
    {
      month: 'short',
      day: 'numeric',
      ...(date.getFullYear() !== today.getFullYear()
        ? { year: 'numeric' }
        : {}),
    },
  )
}


// ==================================================
// CONVERSATION HISTORY
// ==================================================

export default function ConversationHistory({

  conversations,
  activeConversationId,
  loading,
  disabled,
  error,
  onNewChat,
  onSelect,
  onRename,
  onDelete,
  onRefresh,

}: ConversationHistoryProps) {

  const [search, setSearch] = useState('')

  const [collapsed, setCollapsed] = useState(false)

  const [editingId, setEditingId] =
    useState<string | null>(null)

  const [editingTitle, setEditingTitle] =
    useState('')

  const [deletingId, setDeletingId] =
    useState<string | null>(null)

  const [busy, setBusy] = useState(false)

  const [actionError, setActionError] =
    useState('')

  const locked = disabled || busy


  // ------------------------------------------------
  // SEARCH AND SORT
  // ------------------------------------------------

  const filteredConversations = useMemo(() => {

    const query = search.trim().toLowerCase()

    return [...conversations]

      .filter((conversation) => {

        if (!query) return true

        return [
          conversation.title,
          conversation.dataset_name ?? '',
        ].some((value) =>
          value.toLowerCase().includes(query)
        )
      })

      .sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      )

  }, [conversations, search])


  // ------------------------------------------------
  // RENAME
  // ------------------------------------------------

  function beginRename(
    conversation: ConversationSummary,
  ) {

    if (locked) return

    setActionError('')
    setDeletingId(null)

    setEditingId(
      conversation.conversation_id
    )

    setEditingTitle(
      conversation.title
    )
  }


  async function saveRename() {

    if (
      !editingId ||
      !editingTitle.trim() ||
      locked
    ) return

    setBusy(true)
    setActionError('')

    try {

      await onRename(
        editingId,
        editingTitle.trim(),
      )

      setEditingId(null)
      setEditingTitle('')

    } catch (requestError) {

      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to rename conversation.'
      )

    } finally {

      setBusy(false)
    }
  }


  // ------------------------------------------------
  // DELETE
  // ------------------------------------------------

  async function confirmDelete(
    conversationId: string,
  ) {

    if (locked) return

    setBusy(true)
    setActionError('')

    try {

      await onDelete(conversationId)

      setDeletingId(null)

    } catch (requestError) {

      setActionError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to delete conversation.'
      )

    } finally {

      setBusy(false)
    }
  }


  // ------------------------------------------------
  // COLLAPSED PANEL
  // ------------------------------------------------

  if (collapsed) {

    return (

      <aside
        aria-label="Conversation history"
        className="flex shrink-0 flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#13141c] p-2"
      >

        <button
          type="button"
          title="Expand conversation history"
          aria-label="Expand conversation history"
          onClick={() => setCollapsed(false)}
          className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white"
        >

          <PanelLeftOpen size={19} />

        </button>

        <button
          type="button"
          title="New conversation"
          aria-label="New conversation"
          disabled={locked}
          onClick={onNewChat}
          className="rounded-lg bg-violet-500/10 p-2 text-violet-400 transition hover:bg-violet-500/20 disabled:opacity-40"
        >

          <Plus size={19} />

        </button>

      </aside>
    )
  }


  // ------------------------------------------------
  // EXPANDED PANEL
  // ------------------------------------------------

  return (

    <aside
      aria-label="Conversation history"
      className="flex w-full shrink-0 flex-col gap-4 rounded-xl border border-white/10 bg-[#13141c] p-3 lg:w-[260px]"
    >

      {/* Panel header */}

      <div className="flex items-center justify-between gap-2">

        <div className="flex items-center gap-2">

          <MessagesSquare
            size={17}
            className="text-violet-400"
          />

          <span className="text-sm font-semibold text-zinc-200">

            Conversations

          </span>

        </div>

        <button
          type="button"
          title="Collapse conversation history"
          aria-label="Collapse conversation history"
          onClick={() => setCollapsed(true)}
          className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-white"
        >

          <PanelLeftClose size={17} />

        </button>

      </div>


      {/* New conversation */}

      <button
        type="button"
        disabled={locked}
        onClick={onNewChat}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-violet-500/25 bg-violet-500/10 px-3 py-3 text-sm font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-40"
      >

        <Plus size={17} />

        New conversation

      </button>


      {/* Conversation search */}

      <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#0b0b0f] px-3 py-2.5">

        <Search
          size={15}
          className="shrink-0 text-zinc-500"
        />

        <input
          type="search"
          aria-label="Search conversations"
          placeholder="Search conversations..."
          value={search}
          onChange={(event) =>
            setSearch(event.target.value)
          }
          className="min-w-0 flex-1 bg-transparent text-xs text-zinc-200 outline-none placeholder:text-zinc-600"
        />

        {search && (

          <button
            type="button"
            aria-label="Clear conversation search"
            onClick={() => setSearch('')}
            className="text-zinc-500 hover:text-white"
          >

            <X size={14} />

          </button>

        )}

      </div>


      {/* Library heading */}

      <div className="flex items-center justify-between px-1">

        <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">

          Recent conversations

        </span>

        <button
          type="button"
          title="Refresh conversations"
          aria-label="Refresh conversations"
          disabled={loading || locked}
          onClick={onRefresh}
          className="text-zinc-500 hover:text-violet-400 disabled:opacity-40"
        >

          <RefreshCw
            size={14}
            className={loading ? 'animate-spin' : ''}
          />

        </button>

      </div>


      {/* Loading indicator */}

      {loading && (

        <div
          role="status"
          className="flex items-center justify-center gap-2 py-6 text-xs text-zinc-500"
        >

          <LoaderCircle
            size={16}
            className="animate-spin"
          />

          Loading history...

        </div>

      )}


      {/* Error feedback */}

      {(error || actionError) && (

        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-300"
        >

          <CircleAlert
            size={15}
            className="shrink-0"
          />

          <span>

            {actionError || error}

          </span>

        </div>

      )}


      {/* Empty state */}

      {!loading &&
        !error &&
        filteredConversations.length === 0 && (

          <div className="flex flex-col items-center gap-3 px-3 py-8 text-center">

            <MessagesSquare
              size={28}
              className="text-zinc-600"
            />

            <p className="text-xs text-zinc-400">

              {search
                ? 'No matching conversations.'
                : 'No saved conversations yet.'}

            </p>

            <p className="text-[11px] leading-relaxed text-zinc-600">

              {search
                ? 'Try another search.'
                : 'Start a conversation to build your history.'}

            </p>

          </div>

        )}


      {/* Conversation library */}

      <div className="flex max-h-[65vh] flex-col gap-2 overflow-y-auto pr-1">

        {filteredConversations.map((conversation) => {

          const identifier =
            conversation.conversation_id

          const active =
            identifier === activeConversationId

          const editing =
            identifier === editingId

          const deleting =
            identifier === deletingId

          return (

            <div
              key={identifier}
              className={`rounded-lg border p-2.5 transition ${
                active
                  ? 'border-violet-500/30 bg-violet-500/10'
                  : 'border-transparent hover:border-white/5 hover:bg-white/[0.03]'
              }`}
            >

              {editing ? (

                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    void saveRename()
                  }}
                  className="flex flex-col gap-2"
                >

                  <input
                    autoFocus
                    aria-label="Conversation title"
                    value={editingTitle}
                    maxLength={120}
                    disabled={locked}
                    onChange={(event) =>
                      setEditingTitle(event.target.value)
                    }
                    onKeyDown={(event) => {

                      if (
                        event.key === 'Escape' &&
                        !locked
                      ) {

                        setEditingId(null)
                      }

                    }}
                    className="w-full rounded-md border border-violet-500/30 bg-[#0b0b0f] px-2 py-2 text-xs text-white outline-none"
                  />

                  <div className="flex justify-end gap-2">

                    <button
                      type="button"
                      aria-label="Cancel rename"
                      disabled={locked}
                      onClick={() => setEditingId(null)}
                      className="rounded-md p-1.5 text-zinc-400 hover:bg-white/5"
                    >

                      <X size={15} />

                    </button>

                    <button
                      type="submit"
                      aria-label="Save conversation title"
                      disabled={
                        locked ||
                        !editingTitle.trim()
                      }
                      className="rounded-md bg-emerald-500/10 p-1.5 text-emerald-400 disabled:opacity-40"
                    >

                      <Check size={15} />

                    </button>

                  </div>

                </form>

              ) : (

                <>

                  {/* Conversation selection */}

                  <button
                    type="button"
                    disabled={locked}
                    aria-current={
                      active ? 'true' : undefined
                    }
                    title={conversation.title}
                    onClick={() => {

                      setActionError('')
                      setDeletingId(null)

                      onSelect(identifier)

                    }}
                    className="block w-full text-left disabled:opacity-60"
                  >

                    <div
                      className={`truncate text-xs font-medium ${
                        active
                          ? 'text-violet-200'
                          : 'text-zinc-300'
                      }`}
                    >

                      {conversation.title}

                    </div>

                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-zinc-500">

                      {conversation.dataset_name ? (

                        <>

                          <Database
                            size={12}
                            className="shrink-0"
                          />

                          <span
                            title={conversation.dataset_name}
                            className="truncate"
                          >

                            {conversation.dataset_name}

                          </span>

                        </>

                      ) : (

                        <span>General conversation</span>

                      )}

                    </div>

                  </button>


                  {/* Metadata and actions */}

                  <div className="mt-2 flex items-center justify-between gap-2">

                    <span className="text-[10px] text-zinc-600">

                      {formatDate(
                        conversation.updated_at
                      )}

                      {' · '}

                      {conversation.message_count} messages

                    </span>

                    <div className="flex items-center gap-1">

                      <button
                        type="button"
                        title="Rename conversation"
                        aria-label={`Rename ${conversation.title}`}
                        disabled={locked}
                        onClick={() =>
                          beginRename(conversation)
                        }
                        className="rounded p-1.5 text-zinc-500 hover:bg-white/5 hover:text-violet-300 disabled:opacity-40"
                      >

                        <Pencil size={13} />

                      </button>

                      <button
                        type="button"
                        title="Delete conversation"
                        aria-label={`Delete ${conversation.title}`}
                        disabled={locked}
                        onClick={() => {

                          setActionError('')
                          setEditingId(null)
                          setDeletingId(identifier)

                        }}
                        className="rounded p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400 disabled:opacity-40"
                      >

                        <Trash2 size={13} />

                      </button>

                    </div>

                  </div>


                  {/* Inline deletion confirmation */}

                  {deleting && (

                    <div className="mt-3 rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5">

                      <p className="text-[11px] leading-relaxed text-rose-200">

                        Delete this conversation and its
                        saved messages? Your dataset will
                        not be deleted.

                      </p>

                      <div className="mt-3 flex justify-end gap-2">

                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => setDeletingId(null)}
                          className="rounded px-2 py-1.5 text-[11px] text-zinc-400 hover:bg-white/5"
                        >

                          Cancel

                        </button>

                        <button
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            void confirmDelete(identifier)
                          }
                          className="rounded bg-rose-500/15 px-2 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
                        >

                          Delete

                        </button>

                      </div>

                    </div>

                  )}

                </>

              )}

            </div>

          )
        })}

      </div>


      {/* Persistent storage footer */}

      <div className="mt-auto border-t border-white/5 px-1 pt-3">

        <div className="flex items-center gap-2">

          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />

          <span className="text-[10px] text-zinc-500">

            Local conversation storage

          </span>

        </div>

        <p className="mt-1.5 text-[10px] text-zinc-600">

          {conversations.length} saved conversations

        </p>

      </div>

    </aside>
  )
}
