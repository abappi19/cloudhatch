import { useState } from 'react'
import { useDrainPreview, useStartMaintenance } from '../hooks/use-maintenance'
import { toast } from '../stores/toast.store'
import { Button } from './ui/button.ui'
import { Dialog } from './ui/dialog.ui'

/**
 * Maintenance for one node: first the plan (which instance moves where), then, once confirmed, the moves
 * still to do until there are none.
 */
export function MaintenanceDialog({ node, name, onClose }: { node: string; name: string; onClose: () => void }) {
  const [started, setStarted] = useState(false)
  const preview = useDrainPreview(node, started)
  const start = useStartMaintenance()
  const [total, setTotal] = useState(0)
  const moves = preview.data?.moves ?? []
  const stuck = moves.filter((m) => !m.to)
  return (
    <Dialog open onClose={onClose} title={`Maintenance on ${name}`} className="max-w-2xl">
      <div className="grid gap-4 p-5">
        {preview.isPending ? (
          <p className="text-muted">Working out where its instances can go…</p>
        ) : preview.error ? (
          <p className="text-danger">{preview.error.message}</p>
        ) : !started ? (
          <>
            <p>New instances stop going to {name}, and these move to other nodes. Each restarts once on its new node.</p>
            {moves.length ? (
              <table className="w-full">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-1 font-medium">Instance</th>
                    <th className="py-1 font-medium">Project</th>
                    <th className="py-1 font-medium">Moves to</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((m) => (
                    <tr key={m.instanceId} className="border-t border-line">
                      <td className="py-1.5">{m.name}</td>
                      <td className="py-1.5 text-muted">{m.project}</td>
                      <td className={m.to ? 'py-1.5' : 'py-1.5 text-danger'}>{m.to ?? 'No node has room'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-muted">No instances run on it.</p>
            )}
            {stuck.length > 0 && <p className="text-danger">{stuck.length} can't move until another node has room. They keep running here until then.</p>}
          </>
        ) : moves.length ? (
          <div className="grid gap-2">
            <p>
              Moving instances: {total - moves.length} of {total} done.
            </p>
            <progress className="w-full" max={total} value={total - moves.length} />
            <p className="text-muted">Next: {moves[0]!.name}</p>
          </div>
        ) : (
          <p>Every instance has moved. {name} is ready for maintenance.</p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{started ? 'Close' : 'Cancel'}</Button>
          {!started && (
            <Button
              variant="primary"
              disabled={!preview.data || start.isPending}
              onClick={() =>
                start.mutate(node, {
                  onSuccess: () => {
                    setTotal(moves.length)
                    setStarted(true)
                    toast(`${name} is going into maintenance.`)
                  },
                  onError: (e) => toast(e.message, 'error'),
                })
              }
            >
              Start maintenance
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}
