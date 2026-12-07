import { useEffect, useState } from 'react'
import { useLocation } from 'wouter'
import { SERVICES } from '../../consts/services.const'
import { cn } from '../../utils/cn.util'
import { Dialog } from '../ui/dialog.ui'
import { Icon } from '../ui/icon.ui'
import { ServiceTile } from './service-tile.component'
import { PreviewBadge } from '../ui/preview-badge.ui'

/** Finds services by name, category or what they do. */
export const searchServices = (query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return SERVICES.filter((s) => words.every((w) => `${s.name} ${s.category} ${s.summary} ${s.kind}`.toLowerCase().includes(w)))
}

/**
 * The top bar's search box. It opens a list of services to jump to; "/" or Ctrl+K (⌘K on a Mac) opens
 * it from anywhere but a text field. Arrow keys move, Enter opens.
 */
export function ServiceSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [, navigate] = useLocation()
  const found = searchServices(query)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])

  const close = () => {
    setOpen(false)
    setQuery('')
    setAt(0)
  }
  const go = (kind: string) => {
    close()
    navigate(`/${kind}`)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 w-full max-w-md min-w-0 cursor-pointer items-center gap-2 rounded border border-bar-line bg-white/5 px-2.5 text-bar-muted hover:border-bar-muted"
      >
        <Icon name="search" />
        <span className="truncate">Search services</span>
        <kbd className="ml-auto hidden rounded border border-bar-line px-1.5 font-sans text-xs sm:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onClose={close} title="Go to a service" className="mt-[12vh] mb-auto">
        <div className="p-3">
          <input
            autoFocus
            aria-label="Service name"
            role="combobox"
            aria-expanded
            aria-controls="service-results"
            aria-activedescendant={found[at] ? `service-${found[at].kind}` : undefined}
            placeholder="Instances, buckets, VPCs…"
            className="h-10 w-full rounded border border-line-strong/60 bg-surface px-3 text-base"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setAt(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1))
              else if (e.key === 'ArrowUp') setAt(Math.max(at - 1, 0))
              else if (e.key === 'Enter' && found[at]) go(found[at].kind)
              else return
              e.preventDefault()
            }}
          />
          <ul id="service-results" role="listbox" className="mt-2 max-h-80 overflow-y-auto">
            {found.map((s, i) => (
              <li
                key={s.kind}
                id={`service-${s.kind}`}
                role="option"
                aria-selected={i === at}
                onMouseEnter={() => setAt(i)}
                onClick={() => go(s.kind)}
                className={cn('flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5', i === at && 'bg-subtle')}
              >
                <ServiceTile service={s} />
                <span className="grid">
                  <span className="font-medium">
                    {s.name}
                    <PreviewBadge kind={s.kind} />
                  </span>
                  <span className="text-xs text-muted">
                    {s.category}: {s.summary}
                  </span>
                </span>
              </li>
            ))}
            {!found.length && <li className="px-2 py-4 text-center text-muted">No service matches "{query}".</li>}
          </ul>
        </div>
      </Dialog>
    </>
  )
}
