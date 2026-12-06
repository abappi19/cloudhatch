import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { incusFor } from '@cloudhatch/feature-nodes'
import type { Handler, Step } from '@cloudhatch/jobs'
import { getInstance, setInstance } from '../instances/instances.service'
import { planEvacuation } from '../maintenance/plan.service'
import { POLL_MS, incusInstance, settled } from './steps.service'

type Move = { instanceId: string; projectId: string; to: string; running: boolean; live: boolean; operation?: string }

/**
 * `node.evacuate`: moves the instances off a node in maintenance, one at a time, to where the plan puts
 * them. A running VM moves live; when Incus can't (its storage or config), or for a container, the instance
 * is stopped, moved and started again. `start` picks the next one, then `stop`, `move`, `boot` and `record`,
 * each waiting on its operation. What can't move (an attached volume, no room) stays, and the job ends when
 * nothing else can, or when the node leaves maintenance.
 *
 * ponytail: an instance's own jobs (stop, resize) can run while it moves; hold them off with a per-instance
 * lock if that ever bites.
 */
export const evacuateNode: Handler = async (job) => {
  const node = await db.select({ status: nodes.status }).from(nodes).where(eq(nodes.id, job.resourceId)).get()
  if (node?.status !== 'draining') return { done: true }
  if (job.step === 'start') {
    const next = (await planEvacuation(job.resourceId)).find((m) => m.to)
    if (!next) return { done: true, state: {} }
    const status = (await incusInstance(incusFor(next.projectId, job.resourceId), next.instanceId))?.status
    const kind = (await getInstance(next.instanceId))!.kind
    const move: Move = {
      instanceId: next.instanceId,
      projectId: next.projectId,
      to: next.to!,
      running: status === 'Running',
      live: status === 'Running' && kind === 'vm',
    }
    return { next: 'stop', state: move }
  }

  const move = job.state as Move
  const here = incusFor(move.projectId, job.resourceId)
  const there = incusFor(move.projectId, move.to)
  const after = async (next: string): Promise<Step> =>
    (await settled(here, job)) ? { next, state: { ...move, operation: undefined } } : { next: job.step, delayMs: POLL_MS }
  switch (job.step) {
    case 'stop':
      if (move.live || !move.running) return { next: 'move', state: { ...move, operation: undefined } }
      return { next: 'stopped', state: { ...move, operation: (await here.instances.setState(move.instanceId, { action: 'stop', timeout: 60 })).id } }
    case 'stopped':
      return after('move')
    case 'move':
      if ((await there.instances.get(move.instanceId)).location === move.to) return { next: 'boot', state: { ...move, operation: undefined } }
      return { next: 'moved', state: { ...move, operation: (await there.instances.move(move.instanceId, { live: move.live })).id } }
    case 'moved':
      try {
        return await after('boot')
      } catch (error) {
        // Incus couldn't move it live: stop, move and start it instead.
        if (move.live) return { next: 'stop', state: { ...move, live: false, operation: undefined } }
        throw error
      }
    case 'boot':
      if (!move.running || move.live || (await incusInstance(there, move.instanceId))?.status === 'Running') return { next: 'record', state: move }
      return { next: 'booted', state: { ...move, operation: (await there.instances.setState(move.instanceId, { action: 'start' })).id } }
    case 'booted':
      return after('record')
    default:
      await setInstance(move.instanceId, { nodeId: move.to })
      return { next: 'start', state: {} }
  }
}
