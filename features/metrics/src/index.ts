import { Elysia } from 'elysia'
import { metricsRoute } from './routes/metrics.route'

export { metricNames, type Metric } from './consts/metrics.const'
export { queryMetric, type MetricQuery, type Point } from './services/query.service'
export { recordInstanceState } from './services/write.service'
export type { InstanceState } from './types/instance-state.type'

/** Instance metrics: written from each instance's Incus state, stored in VictoriaMetrics, read for charts, alarms and auto-scaling. */
export const metricsFeature = new Elysia({ name: 'feature-metrics', prefix: '/v1/projects/:project/metrics' }).use(metricsRoute)
