import { type ReactNode, useEffect, useId, useRef } from 'react'
import { cn } from '../../utils/cn.util'

/**
 * A modal over the page. The browser's <dialog> keeps focus inside and closes on Escape; a click on the
 * backdrop closes it too. The content mounts only while it's open, so it starts fresh.
 */
export function Dialog({
  open,
  onClose,
  title,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal?.()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn('m-auto w-[calc(100%-2rem)] max-w-lg rounded-md border border-line bg-surface p-0 text-fg shadow-xl backdrop:bg-black/50', className)}
    >
      {open && (
        <>
          <h2 id={id} className="border-b border-line px-5 py-3 text-base font-semibold">
            {title}
          </h2>
          {children}
        </>
      )}
    </dialog>
  )
}
