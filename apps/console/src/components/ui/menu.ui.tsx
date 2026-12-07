import { type ReactNode, useEffect, useRef, useState } from 'react'
import { cn } from '../../utils/cn.util'

/**
 * A button that opens a panel under it. A click outside or Escape closes it. `children` gets `close`, for
 * items that act and then close the panel.
 */
export function Menu({
  trigger,
  label,
  align = 'left',
  className,
  panelClassName,
  children,
}: {
  trigger: ReactNode
  label: string
  align?: 'left' | 'right'
  className?: string
  panelClassName?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} className={className} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div
          className={cn(
            'absolute top-full z-40 mt-1 min-w-48 rounded-md border border-line bg-surface p-1 text-fg shadow-lg',
            align === 'right' ? 'right-0' : 'left-0',
            panelClassName,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export const menuItemClass = 'flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-left hover:bg-subtle'
