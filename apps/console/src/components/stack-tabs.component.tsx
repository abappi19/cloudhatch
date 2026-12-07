import { useDrift, useStack } from '../hooks/use-stack'
import { StackEditor } from './stack-editor.component'
import { KeyValues, Panel } from './ui/panel.ui'
import { StatusBadge } from './ui/status-badge.ui'

const th = 'px-4 py-2 text-left text-xs font-medium text-muted'
const td = 'px-4 py-2 border-t border-line align-top'

/** The resources the stack made, with their IDs. */
export function StackResources({ name }: { name: string }) {
  const { data, error } = useStack(name)
  if (error) return <p className="text-danger">{error.message}</p>
  return (
    <Panel title="Resources">
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Name</th>
            <th className={th}>Type</th>
            <th className={th}>ID</th>
            <th className={th}>Depends on</th>
          </tr>
        </thead>
        <tbody>
          {data?.resources.map((r) => (
            <tr key={r.name}>
              <td className={`${td} font-mono text-xs`}>{r.name}</td>
              <td className={td}>{r.type}</td>
              <td className={`${td} font-mono text-xs`}>{r.physicalId}</td>
              <td className={`${td} font-mono text-xs`}>{r.dependsOn.join(', ') || '–'}</td>
            </tr>
          ))}
          {data?.resources.length === 0 && (
            <tr>
              <td colSpan={4} className={`${td} text-center text-muted`}>
                No resources yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Panel>
  )
}

/** The values the template's outputs section resolved to on the last apply. */
export function StackOutputs({ name }: { name: string }) {
  const { data } = useStack(name)
  const outputs = Object.entries(data?.outputs ?? {})
  return (
    <Panel title="Outputs">
      {outputs.length ? (
        <KeyValues items={outputs.map(([k, v]): [string, string] => [k, typeof v === 'string' ? v : JSON.stringify(v)])} />
      ) : (
        <p className="p-4 text-muted">The template has no outputs.</p>
      )}
    </Panel>
  )
}

/** The current template, to change and plan again. */
export function StackTemplate({ name }: { name: string }) {
  const { data } = useStack(name)
  return data ? <StackEditor name={name} template={data.template} /> : <p className="text-muted">Loading…</p>
}

/** Each resource compared with what the stack made. */
export function StackDrift({ name }: { name: string }) {
  const { data, error, isPending } = useDrift(name)
  if (isPending) return <p className="text-muted">Comparing every resource…</p>
  if (error) return <p className="text-danger">{error.message}</p>
  return (
    <Panel title="Drift">
      <table className="w-full">
        <thead>
          <tr>
            <th className={th}>Resource</th>
            <th className={th}>Type</th>
            <th className={th}>State</th>
            <th className={th}>Differences</th>
          </tr>
        </thead>
        <tbody>
          {data.map((r) => (
            <tr key={r.name}>
              <td className={`${td} font-mono text-xs`}>{r.name}</td>
              <td className={td}>{r.type}</td>
              <td className={td}>
                <StatusBadge status={r.status === 'in-sync' ? 'ok' : r.status === 'deleted' ? 'failed' : 'modified'} />
              </td>
              <td className={`${td} font-mono text-xs`}>{'differences' in r && r.differences ? JSON.stringify(r.differences) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
