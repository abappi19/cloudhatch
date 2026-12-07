import { useState } from 'react'
import { MaintenanceDialog } from '../components/maintenance-dialog.component'
import { Button } from '../components/ui/button.ui'
import { KeyValues, Panel } from '../components/ui/panel.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import { useBackUpNow, useBackups, useClusterHealth } from '../hooks/use-cluster'
import { useEndMaintenance } from '../hooks/use-maintenance'
import { useMe } from '../hooks/use-session'
import { toast } from '../stores/toast.store'
import { bytes } from '../utils/format.util'

const th = 'px-4 py-2 text-left text-xs font-medium text-muted'
const td = 'px-4 py-2 border-t border-line'

/** The cluster at a glance, and its database backups. Cluster admins only. */
export function ClusterScreen() {
  const { data: me } = useMe()
  const health = useClusterHealth()
  const backups = useBackups()
  const backUp = useBackUpNow()
  const end = useEndMaintenance()
  const [maintaining, setMaintaining] = useState<{ id: string; name: string } | null>(null)
  if (!me?.admin) return <p className="text-muted">Only a cluster admin can see the cluster's status.</p>
  if (health.isPending) return <p className="text-muted">Loading…</p>
  if (!health.data) return <p className="text-danger">{health.error?.message}</p>
  const h = health.data
  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Cluster status</h1>
        <StatusBadge status={h.status === 'ok' ? 'ok' : 'degraded'} />
      </header>
      <Panel title="Overview">
        <KeyValues
          items={[
            ['Database', h.database ? 'Answering' : 'Not answering'],
            ['Jobs queued', String(h.jobs.queued)],
            ['Jobs running', String(h.jobs.running)],
            ['Jobs failed in the last day', String(h.jobs.failedLastDay)],
            ['Last backup', h.lastBackup ? <Time key="b" iso={h.lastBackup.createdAt} /> : 'None yet'],
          ]}
        />
      </Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Nodes">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Status</th>
                <th className={th}>Roles</th>
                <th className={th}>Last seen</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {h.nodes.map((n) => (
                <tr key={n.id}>
                  <td className={td}>{n.name}</td>
                  <td className={td}>
                    <StatusBadge status={n.status} />
                  </td>
                  <td className={td}>{[n.roles].flat().join(', ')}</td>
                  <td className={td}>{n.lastSeenAt ? <Time iso={n.lastSeenAt} /> : 'Never'}</td>
                  <td className={`${td} text-right`}>
                    {n.status === 'draining' ? (
                      <Button
                        size="sm"
                        disabled={end.isPending}
                        onClick={() =>
                          end.mutate(n.id, { onSuccess: () => toast(`${n.name} is out of maintenance.`), onError: (e) => toast(e.message, 'error') })
                        }
                      >
                        End maintenance
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => setMaintaining({ id: n.id, name: n.name })}>
                        Maintenance
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Services">
          <table className="w-full">
            <tbody>
              {h.services.map((s) => (
                <tr key={s.name}>
                  <td className={td}>{s.name}</td>
                  <td className={td}>{s.configured ? <StatusBadge status={s.up ? 'running' : 'failed'} /> : <span className="text-muted">Not set up</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
      {h.jobs.recentFailures.length > 0 && (
        <Panel title="Jobs that failed in the last day">
          <table className="w-full">
            <thead>
              <tr>
                <th className={th}>Job</th>
                <th className={th}>Resource</th>
                <th className={th}>Error</th>
                <th className={th}>When</th>
              </tr>
            </thead>
            <tbody>
              {h.jobs.recentFailures.map((j) => (
                <tr key={j.id}>
                  <td className={`${td} font-mono text-xs`}>{j.kind}</td>
                  <td className={`${td} font-mono text-xs`}>{j.resourceId}</td>
                  <td className={`${td} text-danger`}>{j.error ?? '–'}</td>
                  <td className={td}>
                    <Time iso={j.failedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {maintaining && <MaintenanceDialog node={maintaining.id} name={maintaining.name} onClose={() => setMaintaining(null)} />}
      <Panel
        title="Database backups"
        actions={
          <Button
            disabled={backUp.isPending}
            onClick={() => backUp.mutate(undefined, { onSuccess: () => toast('Backing up the database.'), onError: (e) => toast(e.message, 'error') })}
          >
            Back up now
          </Button>
        }
      >
        <table className="w-full">
          <thead>
            <tr>
              <th className={th}>File</th>
              <th className={th}>Size</th>
              <th className={th}>Made</th>
            </tr>
          </thead>
          <tbody>
            {backups.data?.map((b) => (
              <tr key={b.name}>
                <td className={`${td} font-mono text-xs`}>{b.name}</td>
                <td className={td}>{bytes(b.size)}</td>
                <td className={td}>
                  <Time iso={b.createdAt} />
                </td>
              </tr>
            ))}
            {backups.data?.length === 0 && (
              <tr>
                <td colSpan={3} className={`${td} text-center text-muted`}>
                  No backups yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}
