import { useRuns, useSetScheduleEnabled } from '../hooks/use-schedule'
import { toast } from '../stores/toast.store'
import type { Resource } from '../types/resource.type'
import { Button } from './ui/button.ui'
import { KeyValues, Panel } from './ui/panel.ui'
import { StatusBadge } from './ui/status-badge.ui'
import { Time } from './ui/time.ui'

const th = 'px-4 py-2 text-left text-xs font-medium text-muted'
const td = 'px-4 py-2 border-t border-line align-top'

/** When a schedule runs next, turning it off or on, and its run history. */
export function ScheduleRuns({ schedule }: { schedule: Resource }) {
  const runs = useRuns(schedule.id)
  const toggle = useSetScheduleEnabled(schedule.id)
  const enabled = schedule.enabled !== false
  return (
    <div className="grid gap-4">
      <Panel
        title="Next run"
        actions={
          <Button
            disabled={toggle.isPending}
            onClick={() => toggle.mutate(!enabled, { onSuccess: () => toast(enabled ? 'Turned the schedule off.' : 'Turned the schedule on.') })}
          >
            {enabled ? 'Turn off' : 'Turn on'}
          </Button>
        }
      >
        <KeyValues
          items={[
            ['Next run', enabled && schedule.nextRunAt ? <Time key="n" iso={schedule.nextRunAt as string} /> : 'Off'],
            ['When', `${String(schedule.expression)} (${String(schedule.timeZone)})`],
          ]}
        />
      </Panel>
      <Panel title="Run history">
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>Ran</th>
              <th className={th}>Result</th>
              <th className={th}>Took</th>
              <th className={th}>Answer</th>
            </tr>
          </thead>
          <tbody>
            {runs.data?.map((r) => (
              <tr key={r.id}>
                <td className={td}>
                  <Time iso={r.startedAt} />
                </td>
                <td className={td}>
                  <StatusBadge status={r.status === 'succeeded' ? 'ok' : 'failed'} />
                </td>
                <td className={td}>{((new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime()) / 1000).toFixed(1)} s</td>
                <td className={`${td} font-mono text-xs break-all`}>{r.detail}</td>
              </tr>
            ))}
            {runs.data?.length === 0 && (
              <tr>
                <td colSpan={4} className={`${td} text-center text-muted`}>
                  It hasn't run yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {runs.error && <p className="p-4 text-danger">{runs.error.message}</p>}
      </Panel>
    </div>
  )
}
