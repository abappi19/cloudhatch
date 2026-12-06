import { series } from '../consts/metrics.const'
import type { InstanceState } from '../types/instance-state.type'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/**
 * One instance's state as lines of the Prometheus text format with a timestamp, which VictoriaMetrics
 * imports. Disks and network interfaces are summed; the loopback isn't counted.
 */
export function samplesFromState(labels: { project: string; resource: string }, state: InstanceState, at: Date) {
  const nics = Object.entries(state.network ?? {})
    .filter(([name]) => name !== 'lo')
    .map(([, nic]) => nic.counters)
  const values: [string, number | undefined][] = [
    [series.cpu, state.cpu && state.cpu.usage / 1e9],
    [series.memory, state.memory?.usage],
    [series.disk, state.disk && sum(Object.values(state.disk).map((d) => d.usage))],
    [series.networkIn, state.network ? sum(nics.map((c) => c.bytes_received)) : undefined],
    [series.networkOut, state.network ? sum(nics.map((c) => c.bytes_sent)) : undefined],
  ]
  const sel = selector(labels)
  return values.filter(([, v]) => v !== undefined).map(([name, v]) => `${name}${sel} ${v} ${at.getTime()}`)
}

/** `{project="…",resource="…"}`, the values quoted and escaped. */
export const selector = (labels: Record<string, string>) =>
  `{${Object.entries(labels)
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(',')}}`
