import { useState } from 'react'
import { useRestore } from '../hooks/use-restore'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Dialog } from './ui/dialog.ui'

const WHAT = {
  snapshots: ['volume', 'Detach the volume first.'],
  'instance-snapshots': ['instance', 'Stop the instance first.'],
} as const

/** Rolls the volume or instance back to this snapshot, after asking. */
export function RestoreButton({ kind, id, name }: { kind: keyof typeof WHAT; id: string; name: string }) {
  const [open, setOpen] = useState(false)
  const restore = useRestore(kind)
  const [what, before] = WHAT[kind]
  return (
    <>
      <Button onClick={() => setOpen(true)}>Restore</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Restore ${name}?`}>
        <div className="grid gap-4 p-5">
          <p>
            The {what} goes back to how it was when this snapshot was taken. Anything written since is lost. {before}
          </p>
          {restore.error && <p className="text-danger">{restore.error.message}</p>}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={restore.isPending}
              onClick={() =>
                restore.mutate(id, {
                  onSuccess: () => {
                    toast(`Restoring the ${what} from ${name}.`)
                    setOpen(false)
                  },
                })
              }
            >
              Restore
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
