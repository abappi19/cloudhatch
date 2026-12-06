import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { targetGroups } from '../../db/load-balancers.schema'
import { getTargetGroup, setTargets } from './target-group.service'

/** Finds an instance's private address in its subnet (features/instances). */
export type ResolveAddress = (projectId: string, instanceId: string) => Promise<string>

/**
 * Adding and removing instances as targets, for the autoscaler: both are safe to repeat, and
 * deregistering from a group that is gone is fine. A target added
 * by instance takes the group's port.
 */
export const targetGroupsApi = (resolveAddress: ResolveAddress) => ({
  async register({ projectId, targetGroupId, instanceId }: { projectId: string; targetGroupId: string; instanceId: string }) {
    const group = await getTargetGroup(projectId, targetGroupId)
    if (group.targets.some((t) => t.instanceId === instanceId)) return
    await setTargets(projectId, targetGroupId, [...group.targets, { address: await resolveAddress(projectId, instanceId), instanceId }], 'system')
  },
  async deregister({ projectId, targetGroupId, instanceId }: { projectId: string; targetGroupId: string; instanceId: string }) {
    const [group] = await db
      .select()
      .from(targetGroups)
      .where(and(eq(targetGroups.projectId, projectId), eq(targetGroups.id, targetGroupId)))
    if (!group?.targets.some((t) => t.instanceId === instanceId)) return
    await setTargets(
      projectId,
      targetGroupId,
      group.targets.filter((t) => t.instanceId !== instanceId),
      'system',
    )
  },
})
