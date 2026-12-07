import { type Metric, VICTORIAMETRICS_URL, metrics } from '../consts/metrics.const'
import { selector } from '../utils/samples.util'

export type MetricQuery = { projectId: string; resourceId: string; metric: Metric; start: Date; end: Date; stepSeconds: number }
export type Point = { time: Date; value: number }

type QueryRange = { status: string; data: { result: { values: [number, string][] }[] } }

/** One resource's metric from `start` to `end`, a point every `stepSeconds`. Empty when nothing was recorded. */
export async function queryMetric({ projectId, resourceId, metric, start, end, stepSeconds }: MetricQuery): Promise<Point[]> {
  if (!VICTORIAMETRICS_URL) return []
  const params = new URLSearchParams({
    query: metrics[metric].query.replace('{sel}', selector({ project: projectId, resource: resourceId })),
    start: String(start.getTime() / 1000),
    end: String(end.getTime() / 1000),
    step: `${stepSeconds}s`,
  })
  const res = await fetch(`${VICTORIAMETRICS_URL}/api/v1/query_range?${params}`)
  if (!res.ok) throw new Error(`VictoriaMetrics refused the query: ${res.status} ${await res.text()}`)
  const body = (await res.json()) as QueryRange
  return (body.data.result[0]?.values ?? []).map(([t, v]) => ({ time: new Date(t * 1000), value: Number(v) }))
}
