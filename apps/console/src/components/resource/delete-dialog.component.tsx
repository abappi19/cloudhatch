import { useState } from 'react'
import { Button } from '../ui/button.ui'
import { Dialog } from '../ui/dialog.ui'
import { Input } from '../ui/field.ui'

/**
 * Asks before deleting: one resource is confirmed by typing its name, several by typing "delete".
 * `verb` names the action ("Terminate" for instances).
 */
export function DeleteDialog({
  open,
  onClose,
  names,
  noun,
  verb = 'Delete',
  busy,
  onConfirm,
}: {
  open: boolean
  onClose: () => void
  names: string[]
  noun: string
  verb?: string
  busy?: boolean
  onConfirm: () => void
}) {
  const [typed, setTyped] = useState('')
  const word = names.length === 1 ? names[0]! : verb.toLowerCase()
  const what = names.length === 1 ? `${noun} ${names[0]}` : `${names.length} ${noun}s`
  return (
    <Dialog
      open={open}
      onClose={() => {
        setTyped('')
        onClose()
      }}
      title={`${verb} ${what}?`}
    >
      <form
        className="grid gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (typed === word) onConfirm()
        }}
      >
        <p>This can't be undone.</p>
        {names.length > 1 && (
          <ul className="max-h-32 list-inside list-disc overflow-y-auto text-muted">
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <label className="grid gap-1">
          <span>
            Type <strong className="font-mono">{word}</strong> to confirm.
          </span>
          <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={typed !== word || busy}>
            {verb}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
