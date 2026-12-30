
import { useState } from 'react'

import {
  Table2,
  Download,
  Clock3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react'

import type {
  QueryResult,
  DataValue,
} from '../api'


interface QueryResultsProps {
  result: QueryResult
}


function friendlyLabel(column: string): string {

  return column
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b(\w+)(?:\s+\1\b)+/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()

}


function formatCell(
  value: DataValue,
  column: string
): string {

  if (value === null || value === undefined) {
    return 'Not available'
  }

  if (typeof value === 'number') {

    const formatted = value.toLocaleString('en-US', {
      maximumFractionDigits: 4,
    })

    return column.includes('%')
      ? `${formatted}%`
      : formatted

  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No'
  }

  return String(value)

}


function escapeCSV(value: DataValue): string {

  let text = value === null || value === undefined
    ? ''
    : String(value)

  // Protect spreadsheet applications from
  // interpreting untrusted text as formulas.

  if (
    typeof value === 'string' &&
    /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text)
  ) {
    text = "'" + text
  }

  return `"${text.replace(/"/g, '""')}"`

}


function QueryResults({ result }: QueryResultsProps) {

  const [expanded, setExpanded] = useState(true)
  const [visibleRows, setVisibleRows] = useState(10)

  const displayedRows = result.rows.slice(
    0,
    visibleRows
  )


  function downloadCSV() {

    const header = result.columns
      .map(escapeCSV)
      .join(',')

    const rows = result.rows.map((row) =>
      row.map(escapeCSV).join(',')
    )

    const csv = [header, ...rows].join('\r\n')

    const blob = new Blob(
      ['\uFEFF', csv],
      { type: 'text/csv;charset=utf-8;' }
    )

    const url = URL.createObjectURL(blob)

    const link = document.createElement('a')

    link.href = url
    link.download = 'dataprism-ai-query-results.csv'

    document.body.appendChild(link)

    link.click()
    link.remove()

    setTimeout(() => URL.revokeObjectURL(url), 1000)

  }


  return (

    <section
      className="
        mt-4 overflow-hidden rounded-xl
        border border-[#252734]
        bg-[#13141c]
      "
    >

      {/* Result header */}

      <div
        className="
          flex flex-wrap items-center
          justify-between gap-3 p-4
        "
      >

        <div className="flex items-center gap-3">

          <div
            className="
              flex h-10 w-10 items-center
              justify-center rounded-lg
              bg-violet-500/10 text-violet-400
            "
          >
            <Table2 size={20} />
          </div>

          <div>

            <h3 className="text-sm font-semibold text-zinc-100">
              Analytical Results
            </h3>

            <p className="mt-1 text-xs text-zinc-500">
              {result.returned_rows.toLocaleString()} returned records
            </p>

          </div>

        </div>


        <div className="flex items-center gap-2">

          <button
            type="button"
            onClick={downloadCSV}
            disabled={result.rows.length === 0}
            className="
              flex items-center gap-2 rounded-lg
              border border-[#303240]
              px-3 py-2 text-xs text-zinc-300
              transition hover:bg-white/5
              hover:text-white
            "
          >
            <Download size={14} />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? 'Collapse results'
                : 'Expand results'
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

      </div>


      {/* Result table */}

      {expanded && (

        <>

          {result.rows.length > 0 ? (

            <div
              className="
                max-h-[420px] overflow-auto
                border-y border-[#252734]
              "
            >

              <table
                className="
                  w-full border-collapse
                  text-left text-sm
                "
              >

                <thead
                  className="
                    sticky top-0 z-10
                    bg-[#1b1c26]
                  "
                >

                  <tr>

                    <th className="px-4 py-3 text-xs text-zinc-500">
                      #
                    </th>

                    {result.columns.map((column, index) => (

                      <th
                        key={index}
                        className="
                          whitespace-nowrap px-4 py-3
                          text-xs font-semibold
                          text-zinc-300
                        "
                      >
                        {friendlyLabel(column)}
                      </th>

                    ))}

                  </tr>

                </thead>


                <tbody>

                  {displayedRows.map((row, rowIndex) => (

                    <tr
                      key={rowIndex}
                      className="
                        border-t border-[#252734]
                        transition-colors
                        hover:bg-white/[0.025]
                      "
                    >

                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {rowIndex + 1}
                      </td>

                      {row.map((value, columnIndex) => (

                        <td
                          key={columnIndex}
                          className={`
                            whitespace-nowrap px-4 py-3
                            ${
                              typeof value === 'number'
                                ? 'text-right font-medium tabular-nums text-zinc-100'
                                : 'text-zinc-300'
                            }
                          `}
                        >

                          {formatCell(
                            value,
                            result.columns[columnIndex]
                          )}

                        </td>

                      ))}

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          ) : (

            <div className="p-6 text-center text-sm text-zinc-500">
              No matching records were found.
            </div>

          )}


          {/* Progressive row display */}

          {visibleRows < result.rows.length && (

            <div className="flex justify-center border-b border-[#252734] p-3">

              <button
                type="button"
                onClick={() =>
                  setVisibleRows((current) => current + 20)
                }
                className="
                  rounded-lg px-4 py-2 text-xs
                  font-medium text-violet-400
                  hover:bg-violet-500/10
                "
              >
                Show more rows
              </button>

            </div>

          )}

        </>

      )}


      {/* Execution metadata */}

      <div
        className="
          flex flex-wrap items-center
          justify-between gap-3 p-3
          text-xs text-zinc-500
        "
      >

        <div className="flex items-center gap-2 text-emerald-400">

          <CheckCircle2 size={14} />

          Query executed successfully

        </div>

        <div className="flex items-center gap-2">

          <Clock3 size={14} />

          {result.execution_time_ms.toLocaleString(
            'en-US',
            { maximumFractionDigits: 2 }
          )} ms

        </div>

        <span>

          Showing {expanded ? displayedRows.length : 0}
          {' '}of {result.rows.length} rows

        </span>

      </div>


      {result.truncated && (

        <div
          className="
            flex items-start gap-2
            border-t border-amber-500/10
            bg-amber-500/5 p-3
            text-xs text-amber-400
          "
        >

          <AlertTriangle size={15} className="shrink-0" />

          The query exceeded the result limit.
          The table and CSV export contain only
          the returned records.

        </div>

      )}

    </section>

  )

}


export default QueryResults
