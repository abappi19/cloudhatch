import { useMetrics } from '../hooks/use-resources'
import { MetricChart } from './metric-chart.component'

/** A resource's metrics for the last hour, one chart each. */
export function MonitoringTab({ kind, id }: { kind: string; id: string }) {
  const { data, error, isPending } = useMetrics(kind, id)
  if (isPending) return <p className="text-muted">Loading…</p>
  if (error) return <p className="text-danger">{error.message}</p>
  if (!data.length) return <p className="text-muted">No metrics yet.</p>
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {data.map((s) => (
        <MetricChart key={s.name} series={s} />
      ))}
    </div>
  )
}
