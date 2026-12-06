import { useState } from 'react'
import { useInstanceAction } from '../hooks/use-instances'
import { useDeleteResources } from '../hooks/use-resources'
import type { InstanceAction } from '../services/instance.service'
import { toast } from '../stores/toast.store'
import type { Instance } from '../types/resource.type'
import { DeleteDialog } from './resource/delete-dialog.component'
import { Button } from './ui/button.ui'

// Which statuses each action applies to.
const FROM: Record<InstanceAction, Instance['status'][]> = { start: ['stopped'], stop: ['running'], reboot: ['running'] }
const LABEL: Record<InstanceAction, [string, string]> = { start: ['Start', 'Starting'], stop: ['Stop', 'Stopping'], reboot: ['Reboot', 'Rebooting'] }

const names = (rows: Instance[]) => (rows.length === 1 ? rows[0]!.name : `${rows.length} instances`)

/** Start, stop, reboot and terminate, for the chosen instances. A button is off when no chosen instance can take it. */
export function InstanceActions({ instances, onDone, onTerminated }: { instances: Instance[]; onDone?: () => void; onTerminated?: () => void }) {
  const action = useInstanceAction()
  const terminate = useDeleteResources('instances')
  const [confirming, setConfirming] = useState(false)
  const run = (name: InstanceAction) => {
    const rows = instances.filter((i) => FROM[name].includes(i.status))
    action.mutate(
      { ids: rows.map((i) => i.id), action: name },
      {
        onSuccess: () => {
          toast(`${LABEL[name][1]} ${names(rows)}.`)
          onDone?.()
        },
        onError: (e) => toast(e.message, 'error'),
      },
    )
  }
  const live = instances.filter((i) => i.status !== 'terminating' && i.status !== 'terminated')
  return (
    <>
      {(Object.keys(FROM) as InstanceAction[]).map((name) => (
        <Button key={name} disabled={action.isPending || !instances.some((i) => FROM[name].includes(i.status))} onClick={() => run(name)}>
          {LABEL[name][0]}
        </Button>
      ))}
      <Button variant="danger" disabled={!live.length} onClick={() => setConfirming(true)}>
        Terminate
      </Button>
      <DeleteDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        noun="instance"
        verb="Terminate"
        names={live.map((i) => i.name)}
        busy={terminate.isPending}
        onConfirm={() =>
          terminate.mutate(
            live.map((i) => i.id),
            {
              onSuccess: () => {
                toast(`Terminating ${names(live)}.`)
                setConfirming(false)
                onDone?.()
                onTerminated?.()
              },
              onError: (e) => toast(e.message, 'error'),
            },
          )
        }
      />
    </>
  )
}
