// ponytail: read here, not through @cloudhatch/core's env, until core checks it with the rest. Unset means
// no VictoriaMetrics: samples are dropped and queries come back empty, so alarms read INSUFFICIENT_DATA.
export const VICTORIAMETRICS_URL = process.env.CLOUDHATCH_VICTORIAMETRICS_URL

/** The series written per instance, Prometheus-style: counters end in `_total`. */
export const series = {
  cpu: 'cloudhatch_instance_cpu_seconds_total',
  memory: 'cloudhatch_instance_memory_bytes',
  disk: 'cloudhatch_instance_disk_bytes',
  networkIn: 'cloudhatch_instance_network_receive_bytes_total',
  networkOut: 'cloudhatch_instance_network_transmit_bytes_total',
} as const

// Counters become rates over each step (MetricsQL's rate() with no window uses the step).
export const metricNames = ['cpu', 'memory', 'disk', 'network_in', 'network_out'] as const
export type Metric = (typeof metricNames)[number]

/** The metrics the API serves, as a MetricsQL query over the series of one resource (`{sel}`). */
export const metrics: Record<Metric, { unit: string; query: string }> = {
  cpu: { unit: 'percent', query: `rate(${series.cpu}{sel}) * 100` }, // of one vCPU
  memory: { unit: 'bytes', query: `${series.memory}{sel}` },
  disk: { unit: 'bytes', query: `${series.disk}{sel}` },
  network_in: { unit: 'bytes/s', query: `rate(${series.networkIn}{sel})` },
  network_out: { unit: 'bytes/s', query: `rate(${series.networkOut}{sel})` },
}
