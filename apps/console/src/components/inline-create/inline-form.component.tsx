import type { ReactNode } from 'react'
import { Button } from '../ui/button.ui'

/** The body of a "Create new ..." dialog: its fields, the API's error, and Cancel and Create. */
export function InlineForm({
  onSubmit,
  onCancel,
  submitLabel,
  busy,
  error,
  children,
}: {
  onSubmit: () => void
  onCancel: () => void
  submitLabel: string
  busy: boolean
  error?: string
  children: ReactNode
}) {
  return (
    <form
      className="grid gap-4 p-5"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {children}
      {error && <p className="text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
