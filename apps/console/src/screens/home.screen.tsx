import { useQueries } from '@tanstack/react-query'
import { Link } from 'wouter'
import { ServiceTile } from '../components/shell/service-tile.component'
import { Panel } from '../components/ui/panel.ui'
import { Time } from '../components/ui/time.ui'
import { QUERY_KEYS } from '../consts/query-key.const'
import { findService, type Service } from '../consts/services.const'
import { useActivity, useProject } from '../hooks/use-resources'
import { listResources } from '../queries/resource.query'
import { useConsole } from '../stores/console.store'

// The services counted on the home page.
const COUNTED = ['instances', 'volumes', 'buckets', 'vpcs', 'load-balancers', 'postgres', 'valkey', 'alarms']
// What the home page offers before any service was opened.
const STARTERS = ['instances', 'buckets', 'vpcs', 'key-pairs']

const services = (kinds: string[]) => kinds.map(findService).filter((s): s is Service => !!s)

/** Recently used services, how many of each resource the project has, and the latest activity. */
export function HomeScreen() {
  const project = useProject()
  const recent = useConsole((s) => s.recent)
  const activity = useActivity()
  const counts = useQueries({
    queries: COUNTED.map((kind) => ({ queryKey: QUERY_KEYS.resources(project, kind), queryFn: () => listResources(project, kind) })),
  })
  return (
    <div className="grid gap-5">
      <h1 className="text-xl font-semibold">Console home</h1>
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="grid content-start gap-5">
          <Panel title={recent.length ? 'Recently used' : 'Start here'}>
            <ul className="grid gap-1 p-2 sm:grid-cols-2 xl:grid-cols-3">
              {services(recent.length ? recent : STARTERS).map((s) => (
                <li key={s.kind}>
                  <Link href={`/${s.kind}`} className="flex items-center gap-2.5 rounded px-2 py-2 hover:bg-subtle">
                    <ServiceTile service={s} />
                    <span className="grid">
                      <span className="font-medium">{s.name}</span>
                      <span className="text-xs text-muted">{s.summary}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Resources in this project">
            <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-b-md bg-line sm:grid-cols-4">
              {services(COUNTED).map((s, i) => (
                <li key={s.kind} className="bg-surface">
                  <Link href={`/${s.kind}`} className="grid gap-0.5 px-4 py-3 hover:bg-subtle">
                    <span className="text-2xl font-semibold tabular-nums">{counts[i]!.data?.length ?? '–'}</span>
                    <span className="text-muted">{s.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <Panel
          title="Latest activity"
          actions={
            <Link href="/activity" className="text-accent hover:underline">
              All activity
            </Link>
          }
        >
          <ul className="divide-y divide-line">
            {activity.data?.items.slice(0, 8).map((a) => (
              <li key={a.id} className="grid gap-0.5 px-4 py-2.5">
                <span className={a.action.endsWith('.failed') ? 'text-danger' : ''}>{a.message ?? a.action}</span>
                <span className="text-xs text-muted">
                  {a.actor}, <Time iso={a.createdAt} />
                </span>
              </li>
            ))}
            {activity.data && !activity.data.items.length && <li className="px-4 py-6 text-center text-muted">Nothing has happened in this project yet.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  )
}
