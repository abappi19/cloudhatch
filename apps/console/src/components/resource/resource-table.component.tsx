import { type ReactNode, useMemo, useState } from 'react'
import { cn } from '../../utils/cn.util'
import { Button } from '../ui/button.ui'
import { EmptyState } from '../ui/empty-state.ui'
import { Input } from '../ui/field.ui'
import { Icon } from '../ui/icon.ui'
import { Menu } from '../ui/menu.ui'

export type Column<T> = {
  key: string
  label: string
  /** The cell; the row's own field by default. */
  render?: (row: T) => ReactNode
  /** What sorting and the filter compare; the row's own field by default. */
  value?: (row: T) => string | number | null | undefined
  /** Off until picked in the column picker. */
  hidden?: boolean
}

const PAGE = 20

const valueOf = <T,>(col: Column<T>, row: T) => (col.value ? col.value(row) : ((row as Record<string, unknown>)[col.key] as string | number | null | undefined))

/**
 * The list every service shows: a filter box, sortable columns, a column picker, checkboxes with bulk
 * actions for the chosen rows, and pages of 20. `actions` gets the chosen rows and a way to clear them.
 */
export function ResourceTable<T extends { id: string }>({
  title,
  badge,
  rows,
  columns,
  loading,
  error,
  onRefresh,
  actions,
  create,
  empty,
}: {
  title: string
  /** Shown after the title, such as the Preview badge. */
  badge?: ReactNode
  rows: T[] | undefined
  columns: Column<T>[]
  loading?: boolean
  error?: Error | null
  onRefresh?: () => unknown
  actions?: (chosen: T[], clear: () => void) => ReactNode
  create?: ReactNode
  empty?: ReactNode
}) {
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null)
  const [shown, setShown] = useState(() => new Set(columns.filter((c) => !c.hidden).map((c) => c.key)))
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(0)

  const visible = columns.filter((c) => shown.has(c.key))
  const list = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    const out = (rows ?? []).filter((row) => {
      const text =
        columns
          .map((c) => valueOf(c, row) ?? '')
          .join(' ')
          .toLowerCase() +
        ' ' +
        row.id
      return words.every((w) => text.includes(w))
    })
    const col = sort && columns.find((c) => c.key === sort.key)
    if (col)
      out.sort((a, b) => {
        const x = valueOf(col, a) ?? ''
        const y = valueOf(col, b) ?? ''
        const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })
        return sort!.desc ? -order : order
      })
    return out
  }, [rows, columns, filter, sort])

  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const at = Math.min(page, pages - 1)
  const pageRows = list.slice(at * PAGE, at * PAGE + PAGE)
  // Rows that left the list (deleted, filtered out) stop counting as chosen.
  const chosenRows = list.filter((r) => chosen.has(r.id))
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => chosen.has(r.id))
  const toggle = (ids: string[], on: boolean) =>
    setChosen((s) => {
      const next = new Set(s)
      for (const id of ids)
        if (on) next.add(id)
        else next.delete(id)
      return next
    })

  return (
    <section className="rounded-md border border-line bg-surface">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <h1 className="mr-auto text-lg font-semibold">
          {title} <span className="font-normal text-muted">({rows?.length ?? 0})</span>
          {badge}
        </h1>
        {onRefresh && (
          <Button size="icon" aria-label="Refresh" onClick={() => onRefresh()}>
            <Icon name="refresh" />
          </Button>
        )}
        {actions?.(chosenRows, () => setChosen(new Set()))}
        {create}
      </header>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <div className="relative w-full max-w-sm">
          <Icon name="search" className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted" />
          <Input
            aria-label={`Filter ${title.toLowerCase()}`}
            placeholder="Filter by any value"
            className="pl-8"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
          />
        </div>
        <span className="ml-auto text-muted">{list.length ? `${at * PAGE + 1}–${at * PAGE + pageRows.length} of ${list.length}` : '0 of 0'}</span>
        <Button size="icon" variant="ghost" aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)}>
          <Icon name="right" className="size-4 rotate-180" />
        </Button>
        <Button size="icon" variant="ghost" aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
          <Icon name="right" />
        </Button>
        <Menu label="Columns" align="right" className="grid size-8 cursor-pointer place-items-center rounded hover:bg-subtle" trigger={<Icon name="columns" />}>
          {() =>
            columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 hover:bg-subtle">
                <input
                  type="checkbox"
                  checked={shown.has(c.key)}
                  onChange={(e) =>
                    setShown((s) => {
                      const next = new Set(s)
                      if (e.target.checked) next.add(c.key)
                      else next.delete(c.key)
                      return next
                    })
                  }
                />
                {c.label}
              </label>
            ))
          }
        </Menu>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-y border-line bg-subtle/60 text-left text-xs text-muted">
              {actions && (
                <th className="w-10 px-4 py-2">
                  <input
                    type="checkbox"
                    aria-label="Choose every row on this page"
                    checked={allOnPage}
                    onChange={(e) =>
                      toggle(
                        pageRows.map((r) => r.id),
                        e.target.checked,
                      )
                    }
                  />
                </th>
              )}
              {visible.map((c) => {
                const on = sort?.key === c.key
                return (
                  <th key={c.key} className="px-3 py-2 font-medium" aria-sort={on ? (sort!.desc ? 'descending' : 'ascending') : undefined}>
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 hover:text-fg"
                      onClick={() => setSort(on && sort!.desc ? null : { key: c.key, desc: on })}
                    >
                      {c.label}
                      <Icon name={on && sort!.desc ? 'down' : 'up'} className={cn('size-3', !on && 'invisible')} />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr key={row.id} className={cn('border-b border-line last:border-0 hover:bg-subtle/50', chosen.has(row.id) && 'bg-accent/8')}>
                {actions && (
                  <td className="px-4 py-2">
                    <input type="checkbox" aria-label={`Choose ${row.id}`} checked={chosen.has(row.id)} onChange={(e) => toggle([row.id], e.target.checked)} />
                  </td>
                )}
                {visible.map((c) => (
                  <td key={c.key} className="px-3 py-2 align-middle">
                    {c.render ? c.render(row) : String(valueOf(c, row) ?? '–')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loading && !rows && <p className="px-4 py-8 text-center text-muted">Loading…</p>}
      {error && (
        <div className="grid justify-items-center gap-2 px-4 py-8 text-center">
          <p className="text-danger">{error.message}</p>
          {onRefresh && <Button onClick={() => onRefresh()}>Try again</Button>}
        </div>
      )}
      {rows && !list.length && (rows.length ? <EmptyState title="Nothing matches the filter" /> : empty)}
    </section>
  )
}
