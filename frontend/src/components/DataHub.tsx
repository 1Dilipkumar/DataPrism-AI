
import { useEffect, useRef, useState } from 'react'
import {
  UploadCloud,
  Database,
  FileSpreadsheet,
  Trash2,
  LoaderCircle,
  CircleAlert,
  CheckCircle2,
  Table2,
  MessagesSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'

import {
  uploadDataset,
  getDatasets,
  deleteDataset,
  getPreview,
  getErrorMessage,
} from '../api'

import type { Dataset, DataPreview } from '../api'

interface DataHubProps {
  activeDataset: Dataset | null
  onSelect: (dataset: Dataset | null) => void
  onOpenChat: () => void
  disabled?: boolean
}

export default function DataHub({
  activeDataset,
  onSelect,
  onOpenChat,
  disabled = false,
}: DataHubProps) {
  const fileInput = useRef<HTMLInputElement>(null)

  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [progress, setProgress] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)

  const [removeDuplicates, setRemoveDuplicates] = useState(false)
  const [normalizeMissing, setNormalizeMissing] = useState(false)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [preview, setPreview] = useState<DataPreview | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [version, setVersion] = useState<'raw' | 'cleaned'>('cleaned')

  const busy = uploading || deleting !== null || disabled

  async function refreshDatasets() {
    setLoading(true)

    try {
      const response = await getDatasets()

      const items = Array.isArray(response)
        ? response
        : response?.datasets

      if (!Array.isArray(items)) {
        throw new Error('Unexpected dataset list response.')
      }

      setDatasets(items)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshDatasets()
  }, [])

  const activeId = activeDataset?.dataset_id

  useEffect(() => {
    let cancelled = false

    setPreview(null)
    setPreviewError('')

    if (!activeId) {
      setPreviewLoading(false)
      return
    }

    setPreviewLoading(true)

    getPreview(activeId, version, 50)
      .then((data) => {
        if (!cancelled) setPreview(data)
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(getErrorMessage(err))
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [activeId, version])

  function chooseFile(file: File | undefined) {
    if (!file || busy) return

    setError('')
    setSuccess('')
    setSelectedFile(null)

    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      setError('Please select a CSV or Excel file.')
      return
    }

    if (file.size === 0) {
      setError('The selected file is empty.')
      return
    }

    if (file.size > 25 * 1024 * 1024) {
      setError('File size must not exceed 25 MB.')
      return
    }

    setSelectedFile(file)
  }

  async function handleUpload() {
    if (!selectedFile || busy) return

    setUploading(true)
    setProgress(0)
    setError('')
    setSuccess('')

    try {
      const result = await uploadDataset(
        selectedFile,
        removeDuplicates,
        normalizeMissing,
        setProgress,
      )

      onSelect(result)
      setVersion('cleaned')
      setSuccess(`${result.filename} uploaded successfully.`)
      setSelectedFile(null)

      if (fileInput.current) {
        fileInput.current.value = ''
      }

      await refreshDatasets()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(dataset: Dataset) {
    if (busy) return

    const confirmed = window.confirm(
      `Remove "${dataset.filename}" from DataPrism AI?`,
    )

    if (!confirmed) return

    setDeleting(dataset.dataset_id)
    setError('')
    setSuccess('')

    try {
      await deleteDataset(dataset.dataset_id)

      if (activeDataset?.dataset_id === dataset.dataset_id) {
        onSelect(null)
      }

      setSuccess('Dataset removed successfully.')
      await refreshDatasets()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setDeleting(null)
    }
  }

  function formatSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  return (
    <section className="w-full min-w-0 p-5 md:p-8">

      {/* Workspace heading */}

      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-violet-400">
            <Database size={15} />
            Data workspace
          </div>

          <h1 className="text-3xl font-semibold text-white">
            Data Hub
          </h1>

          <p className="mt-2 text-sm text-zinc-400">
            Upload, understand and manage your datasets.
          </p>
        </div>

        <button
          onClick={() => void refreshDatasets()}
          disabled={busy || loading}
          className="flex items-center gap-2 rounded-xl border border-[#252734] bg-[#13141c] px-4 py-2.5 text-sm text-zinc-300 hover:bg-[#252734]"
        >
          <RefreshCw
            size={16}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh
        </button>
      </div>

      {/* Upload and dataset panels */}

      <div className="grid gap-6 xl:grid-cols-2">

        {/* Upload panel */}

        <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

          <h2 className="mb-1 text-lg font-semibold">
            Upload dataset
          </h2>

          <p className="mb-5 text-sm text-zinc-400">
            DataPrism AI automatically identifies your data structure.
          </p>

          <input
            ref={fileInput}
            type="file"
            accept=".csv,.xlsx,.xls"
            className="hidden"
            disabled={busy}
            onChange={(event) => {
              chooseFile(event.target.files?.[0])
              event.target.value = ''
            }}
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
            onDragOver={(event) => {
              event.preventDefault()
              if (!busy) setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              chooseFile(event.dataTransfer.files[0])
            }}
            className={`flex min-h-52 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 transition-colors ${
              dragging
                ? 'border-violet-500 bg-violet-500/10'
                : 'border-[#353746] bg-[#0b0b0f] hover:border-violet-500/60'
            }`}
          >
            <div className="mb-4 rounded-2xl bg-violet-500/10 p-4 text-violet-400">
              <UploadCloud size={32} />
            </div>

            <span className="font-medium text-white">
              Drag and drop your dataset
            </span>

            <span className="mt-2 text-sm text-zinc-400">
              or click to browse files
            </span>

            <span className="mt-4 text-xs text-zinc-500">
              CSV, XLSX, XLS · Maximum 25 MB
            </span>
          </button>

          {selectedFile && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3">
              <FileSpreadsheet
                size={24}
                className="shrink-0 text-violet-400"
              />

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {selectedFile.name}
                </p>

                <p className="text-xs text-zinc-400">
                  {formatSize(selectedFile.size)}
                </p>
              </div>

              <button
                disabled={busy}
                onClick={() => setSelectedFile(null)}
                className="text-zinc-400 hover:text-red-400"
                aria-label="Remove selected file"
              >
                <Trash2 size={17} />
              </button>
            </div>
          )}

          {/* Cleaning options */}

          <div className="mt-5 space-y-3">

            <div className="flex items-center gap-2 text-sm font-medium text-zinc-300">
              <ShieldCheck size={16} className="text-emerald-400" />
              Optional cleaning settings
            </div>

            <label className="flex items-center gap-3 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={removeDuplicates}
                disabled={busy}
                onChange={(event) =>
                  setRemoveDuplicates(event.target.checked)
                }
                className="accent-violet-500"
              />
              Remove duplicate records
            </label>

            <label className="flex items-center gap-3 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={normalizeMissing}
                disabled={busy}
                onChange={(event) =>
                  setNormalizeMissing(event.target.checked)
                }
                className="accent-violet-500"
              />
              Normalize missing-value tokens
            </label>

            <p className="text-xs text-zinc-500">
              The original dataset is preserved in persistent local storage.
            </p>

          </div>

          {uploading && (
            <div className="mt-5">

              <div className="mb-2 flex justify-between text-xs text-zinc-400">
                <span>
                  {progress < 100
                    ? 'Uploading file...'
                    : 'Analyzing and processing dataset...'}
                </span>
                <span>{progress}% transferred</span>
              </div>

              <div className="h-2 overflow-hidden rounded-full bg-[#252734]">
                <div
                  className="h-full rounded-full bg-violet-500 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>

            </div>
          )}

          <button
            onClick={() => void handleUpload()}
            disabled={!selectedFile || busy}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#e11d48] px-4 py-3 text-sm font-semibold text-white hover:bg-[#ff2a54]"
          >
            {uploading ? (
              <LoaderCircle size={18} className="animate-spin" />
            ) : (
              <UploadCloud size={18} />
            )}

            {uploading ? 'Processing dataset...' : 'Upload and analyze'}
          </button>

        </div>

        {/* Dataset library */}

        <div className="rounded-2xl border border-[#252734] bg-[#13141c] p-5">

          <div className="mb-5 flex items-center justify-between">

            <div>
              <h2 className="text-lg font-semibold">
                Dataset library
              </h2>

              <p className="mt-1 text-sm text-zinc-400">
                Select a dataset to begin analysis.
              </p>
            </div>

            <span className="rounded-lg bg-[#252734] px-3 py-1 text-xs text-zinc-300">
              {datasets.length} datasets
            </span>

          </div>

          {loading ? (
            <div className="flex justify-center py-16">
              <LoaderCircle
                size={26}
                className="animate-spin text-violet-400"
              />
            </div>
          ) : datasets.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-[#353746] py-14 text-center">

              <Database size={36} className="mb-4 text-zinc-600" />

              <p className="text-sm font-medium text-zinc-300">
                No datasets available
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                Upload your first dataset to get started.
              </p>

            </div>
          ) : (
            <div className="space-y-3">

              {datasets.map((dataset) => {
                const active =
                  activeDataset?.dataset_id === dataset.dataset_id

                return (
                  <div
                    key={dataset.dataset_id}
                    className={`rounded-xl border p-4 ${
                      active
                        ? 'border-violet-500/60 bg-violet-500/5'
                        : 'border-[#252734] bg-[#0b0b0f]'
                    }`}
                  >
                    <div className="flex items-start gap-3">

                      <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-400">
                        <FileSpreadsheet size={22} />
                      </div>

                      <div className="min-w-0 flex-1">

                        <p className="truncate text-sm font-medium text-white">
                          {dataset.filename}
                        </p>

                        <p className="mt-1 text-xs text-zinc-400">
                          {dataset.rows.toLocaleString()} rows
                          {' · '}
                          {dataset.columns} columns
                        </p>

                        <div className="mt-3 flex flex-wrap gap-2">

                          <span className="rounded-md bg-violet-500/10 px-2 py-1 text-xs text-violet-300">
                            {dataset.domain}
                          </span>

                          {active && (
                            <span className="rounded-md bg-emerald-500/10 px-2 py-1 text-xs text-emerald-400">
                              Active
                            </span>
                          )}

                        </div>

                      </div>

                      <button
                        disabled={busy}
                        onClick={() => void handleDelete(dataset)}
                        className="rounded-lg p-2 text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                        aria-label={`Remove ${dataset.filename}`}
                      >
                        {deleting === dataset.dataset_id ? (
                          <LoaderCircle size={17} className="animate-spin" />
                        ) : (
                          <Trash2 size={17} />
                        )}
                      </button>

                    </div>

                    <button
                      disabled={busy || active}
                      onClick={() => {
                        onSelect(dataset)
                        setVersion('cleaned')
                      }}
                      className="mt-4 w-full rounded-lg border border-[#353746] px-3 py-2 text-xs font-medium text-zinc-300 hover:border-violet-500"
                    >
                      {active ? 'Currently selected' : 'Select dataset'}
                    </button>

                  </div>
                )
              })}

            </div>
          )}

          <p className="mt-5 text-xs text-zinc-500">
            Datasets are saved locally on disk and remain available after application restarts.
            Restarting the backend clears this library.
          </p>

        </div>

      </div>

      {/* Feedback messages */}

      {error && (
        <div role="alert" className="mt-5 flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
          <CircleAlert size={19} className="shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="mt-5 flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300">
          <CheckCircle2 size={19} className="shrink-0" />
          {success}
        </div>
      )}

      {/* Active dataset preview */}

      {activeDataset && (
        <div className="mt-6 min-w-0 rounded-2xl border border-[#252734] bg-[#13141c] p-5">

          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">

            <div>
              <div className="flex items-center gap-2">
                <Table2 size={20} className="text-violet-400" />

                <h2 className="text-lg font-semibold">
                  Dataset preview
                </h2>
              </div>

              <p className="mt-1 text-sm text-zinc-400">
                {activeDataset.filename}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">

              <div className="flex rounded-xl border border-[#252734] bg-[#0b0b0f] p-1">

                {(['raw', 'cleaned'] as const).map((item) => (
                  <button
                    key={item}
                    onClick={() => setVersion(item)}
                    className={`rounded-lg px-4 py-2 text-xs font-medium capitalize ${
                      version === item
                        ? 'bg-violet-500/20 text-violet-300'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {item}
                  </button>
                ))}

              </div>

              <button
                disabled={busy}
                onClick={onOpenChat}
                className="flex items-center gap-2 rounded-xl bg-[#e11d48] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#ff2a54]"
              >
                <MessagesSquare size={17} />
                Analyze with AI
              </button>

            </div>

          </div>

          {previewLoading ? (
            <div className="flex justify-center py-12">
              <LoaderCircle
                size={25}
                className="animate-spin text-violet-400"
              />
            </div>
          ) : previewError ? (
            <p className="py-5 text-sm text-red-400">
              {previewError}
            </p>
          ) : preview ? (
            <>
              <div className="max-h-[450px] overflow-auto rounded-xl border border-[#252734]">

                <table className="w-full whitespace-nowrap text-left text-xs">

                  <thead className="sticky top-0 z-10 bg-[#1b1c26] text-zinc-300">
                    <tr>

                      <th className="border-b border-[#353746] px-4 py-3">
                        #
                      </th>

                      {preview.columns.map((column, index) => (
                        <th
                          key={`${column}-${index}`}
                          className="border-b border-[#353746] px-4 py-3 font-semibold"
                        >
                          {column}
                        </th>
                      ))}

                    </tr>
                  </thead>

                  <tbody>

                    {preview.rows.map((row, rowIndex) => (
                      <tr
                        key={rowIndex}
                        className="border-b border-[#252734] hover:bg-violet-500/5"
                      >
                        <td className="px-4 py-3 text-zinc-500">
                          {rowIndex + 1}
                        </td>

                        {row.map((value, columnIndex) => (
                          <td
                            key={columnIndex}
                            className="max-w-64 truncate px-4 py-3 text-zinc-300"
                            title={value === null ? 'Missing' : String(value)}
                          >
                            {value === null ? (
                              <span className="italic text-zinc-600">
                                Missing
                              </span>
                            ) : (
                              String(value)
                            )}
                          </td>
                        ))}

                      </tr>
                    ))}

                  </tbody>

                </table>

              </div>

              <p className="mt-4 text-xs text-zinc-500">
                Showing {preview.preview_rows.toLocaleString()} of{' '}
                {preview.total_rows.toLocaleString()} records
                {' · '}
                {version === 'raw' ? 'Original data' : 'Cleaned data'}
              </p>

            </>
          ) : null}

        </div>
      )}

    </section>
  )
}
