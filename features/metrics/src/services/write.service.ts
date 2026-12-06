import type { InstanceState } from '../types/instance-state.type'
import { VICTORIAMETRICS_URL } from '../consts/metrics.const'
import { samplesFromState } from '../utils/samples.util'

/** Stores one reading of an instance's state (from its node's agent) in VictoriaMetrics. */
export async function recordInstanceState(projectId: string, instanceId: string, state: InstanceState, at = new Date()) {
  if (!VICTORIAMETRICS_URL) return
  const res = await fetch(`${VICTORIAMETRICS_URL}/api/v1/import/prometheus`, {
    method: 'POST',
    body: samplesFromState({ project: projectId, resource: instanceId }, state, at).join('\n'),
  })
  if (!res.ok) throw new Error(`VictoriaMetrics refused the samples: ${res.status} ${await res.text()}`)
}
