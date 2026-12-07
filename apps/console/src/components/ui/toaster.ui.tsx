import { useToasts } from '../../stores/toast.store'
import { cn } from '../../utils/cn.util'
import { Icon } from './icon.ui'

/** The toasts, in the bottom right corner. Screen readers hear each one as it comes. */
export function Toaster() {
  const { toasts, dismiss } = useToasts()
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 grid justify-items-end gap-2 sm:left-auto">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex max-w-sm items-start gap-3 rounded-md border border-line border-l-4 bg-surface py-2.5 pr-2 pl-3 shadow-lg',
            t.tone === 'ok' ? 'border-l-ok' : 'border-l-danger',
          )}
        >
          <p className="min-w-0 flex-1">{t.message}</p>
          <button type="button" className="cursor-pointer rounded p-0.5 text-muted hover:bg-subtle" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  )
}
