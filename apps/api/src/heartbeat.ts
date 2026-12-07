import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { instances } from '@cloudhatch/feature-instances'
import { shipLogs, type LogLine } from '@cloudhatch/feature-logs'
import { recordInstanceState } from '@cloudhatch/feature-metrics'
import { heartbeatListeners, incusFor } from '@cloudhatch/feature-nodes'

// How much of each instance's console log has been shipped. ponytail: in memory, so after a restart a
// log is shipped again from its start; keep the offsets in the database if the duplicates matter.
const shipped = new Map<string, number>()

/**
 * On each heartbeat of a node: the state of each of its running instances goes to the metrics, and what
 * their console logs printed since the last heartbeat goes to the logs.
 */
export async function onNodeHeartbeat(
  nodeId: string,
  { incus = (project: string) => incusFor(project, nodeId), record = recordInstanceState, ship = shipLogs } = {},
) {
  const running = await db
    .select({ id: instances.id, projectId: instances.projectId })
    .from(instances)
    .where(and(eq(instances.nodeId, nodeId), eq(instances.state, 'running')))
  const lines: LogLine[] = []
  for (const instance of running) {
    // Each project's instances live in its own Incus project.
    const projectIncus = incus(instance.projectId)
    await record(instance.projectId, instance.id, await projectIncus.instances.state(instance.id))
    const log = await projectIncus.instances.consoleLog(instance.id)
    // The console log is a ring buffer: when it got shorter, it started over.
    const from = (shipped.get(instance.id) ?? 0) > log.length ? 0 : (shipped.get(instance.id) ?? 0)
    shipped.set(instance.id, log.length)
    for (const message of log.slice(from).split('\n').filter(Boolean))
      lines.push({ projectId: instance.projectId, resourceId: instance.id, stream: 'console', message })
  }
  await ship(lines)
}

heartbeatListeners.push((nodeId) => onNodeHeartbeat(nodeId))
