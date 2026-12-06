import { api, ok } from '../services/api.service'

/** What the API can chart, in the order the Monitoring tab shows them. */
export const METRICS = [
  ['cpu', 'CPU'],
  ['memory', 'Memory'],
  ['network_in', 'Network in'],
  ['network_out', 'Network out'],
  ['disk', 'Disk'],
] as const

export type MetricName = (typeof METRICS)[number][0]

/** The last hour of one metric of a resource, a point a minute. */
export const getMetric = (project: string, resourceId: string, metric: MetricName) =>
  ok(api.v1.projects({ project }).metrics.get({ query: { resourceId, metric, step: 60 } }))
