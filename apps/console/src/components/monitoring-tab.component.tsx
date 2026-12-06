import { useQueries } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { useProject } from '../hooks/use-resources'
import { getMetric, METRICS } from '../queries/metric.query'
import { MetricChart } from './metric-chart.component'

/** A resource's metrics for the last hour, one chart each, reloaded every minute. */
export function MonitoringTab({ id }: { id: string }) {
  const project = useProject()
  const results = useQueries({
    queries: METRICS.map(([metric]) => ({
      queryKey: QUERY_KEYS.metric(project, id, metric),
      queryFn: () => getMetric(project, id, metric),
      refetchInterval: 60_000,
    })),
  })
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {METRICS.map(([metric, name], i) => {
        const { data, error } = results[i]!
        return <MetricChart key={metric} name={name} unit={data?.unit ?? ''} points={data?.points} error={error?.message} />
      })}
    </div>
  )
}
