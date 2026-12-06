import { asc, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { queryMetric } from '@cloudhatch/feature-metrics'
import type { Handlers } from '@cloudhatch/jobs'
import { type AutoscalingGroup, autoscalingGroups, autoscalingInstances } from '../db/autoscaling.schema'
import type { InstancesApi, TargetGroupsApi } from '../types/compute.type'
import { decide } from '../utils/decide.util'

export const TICK_MS = 60_000

type Deps = { instances: InstancesApi; targetGroups: TargetGroupsApi; query?: typeof queryMetric }
type Member = typeof autoscalingInstances.$inferSelect

/**
 * The `autoscaling.scale` job, one per group, every minute: checks the group's instances, moves desired
 * capacity by the policy, then launches or terminates to match. Runs until the group is deleted. A tick
 * that fails is written to the group's activity and the next one tries again.
 */
export const autoscalingHandlers = ({ instances, targetGroups, query = queryMetric }: Deps): Handlers => {
  const log = (group: AutoscalingGroup, action: string, message?: string) =>
    recordActivity({ projectId: group.projectId, resourceType: 'autoscaling-group', resourceId: group.id, action, actor: 'system', message })

  // Leaves the target group, terminates, forgets. Each part is safe to repeat if a crash cuts it short.
  async function remove(group: AutoscalingGroup, member: Member, why: string) {
    if (member.instanceId) {
      if (group.targetGroupId && member.status === 'in_service')
        await targetGroups.deregister({ projectId: group.projectId, targetGroupId: group.targetGroupId, instanceId: member.instanceId })
      await instances.terminate({ projectId: group.projectId, instanceId: member.instanceId, actor: 'system' })
    }
    await db.delete(autoscalingInstances).where(eq(autoscalingInstances.id, member.id))
    await log(group, 'autoscaling.instance.terminate', `${member.instanceId ?? 'A launch'}: ${why}`)
  }

  async function launch(group: AutoscalingGroup, member: Member) {
    const instanceId = await instances.launch({
      projectId: group.projectId,
      token: member.id,
      name: `${group.name}-${member.id.slice(4, 12)}`,
      template: group.launchTemplate,
      actor: 'system',
    })
    await db.update(autoscalingInstances).set({ instanceId }).where(eq(autoscalingInstances.id, member.id))
    await log(group, 'autoscaling.instance.launch', instanceId)
  }

  // The members' average metric over the last few minutes, from their latest points; undefined without any.
  async function measure(group: AutoscalingGroup, members: Member[], now: Date) {
    const start = new Date(now.getTime() - 5 * TICK_MS)
    const latest = await Promise.all(
      members.map(
        async (m) =>
          (await query({ projectId: group.projectId, resourceId: m.instanceId!, metric: group.targetMetric, start, end: now, stepSeconds: 60 })).at(-1)?.value,
      ),
    )
    const values = latest.filter((v) => v !== undefined)
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined
  }

  async function tick(group: AutoscalingGroup) {
    const now = new Date()
    let members = await db.select().from(autoscalingInstances).where(eq(autoscalingInstances.groupId, group.id)).orderBy(asc(autoscalingInstances.createdAt))

    // Finish launches a crash cut short: the same token gives the same instance.
    for (const m of members.filter((m) => !m.instanceId)) await launch(group, m)
    members = await db.select().from(autoscalingInstances).where(eq(autoscalingInstances.groupId, group.id)).orderBy(asc(autoscalingInstances.createdAt))

    // Health: past its grace, an instance that isn't running is replaced, and a running one goes into service.
    for (const m of members) {
      if (now.getTime() - m.createdAt.getTime() < group.healthCheckGraceSeconds * 1000) continue
      const running = (await instances.status(group.projectId, m.instanceId!)) === 'running'
      if (!running) await remove(group, m, 'not running after its health-check grace')
      else if (m.status === 'pending') {
        if (group.targetGroupId) await targetGroups.register({ projectId: group.projectId, targetGroupId: group.targetGroupId, instanceId: m.instanceId! })
        await db.update(autoscalingInstances).set({ status: 'in_service' }).where(eq(autoscalingInstances.id, m.id))
        await log(group, 'autoscaling.instance.in-service', m.instanceId!)
      }
    }
    members = await db.select().from(autoscalingInstances).where(eq(autoscalingInstances.groupId, group.id)).orderBy(asc(autoscalingInstances.createdAt))

    const inService = members.filter((m) => m.status === 'in_service')
    const metric = await measure(group, inService, now)
    const desired = decide({
      current: inService.length,
      desired: group.desiredCapacity,
      min: group.minSize,
      max: group.maxSize,
      metric,
      target: group.targetValue,
      sinceScaled: group.lastScaledAt ? now.getTime() - group.lastScaledAt.getTime() : Infinity,
      scaleOutCooldownMs: group.scaleOutCooldownSeconds * 1000,
      scaleInCooldownMs: group.scaleInCooldownSeconds * 1000,
    })
    if (desired !== group.desiredCapacity) {
      await db.update(autoscalingGroups).set({ desiredCapacity: desired, lastScaledAt: now }).where(eq(autoscalingGroups.id, group.id))
      const why =
        metric === undefined ? 'kept within min and max' : `${group.targetMetric} ${Math.round(metric * 10) / 10} against a target of ${group.targetValue}`
      await log(group, 'autoscaling.desired.change', `From ${group.desiredCapacity} to ${desired}: ${why}`)
    }

    // Match the instances to desired: launch the missing ones, terminate the oldest extra ones.
    for (let i = members.length; i < desired; i++) {
      const [member] = await db.insert(autoscalingInstances).values({ groupId: group.id }).returning()
      await launch(group, member!)
    }
    for (const m of members.slice(0, Math.max(0, members.length - desired))) await remove(group, m, 'scaled in')
  }

  return {
    'autoscaling.scale': async (job) => {
      const group = await db.select().from(autoscalingGroups).where(eq(autoscalingGroups.id, job.resourceId)).get()
      if (!group) return { done: true }
      if (group.status === 'deleting') {
        for (const m of await db.select().from(autoscalingInstances).where(eq(autoscalingInstances.groupId, group.id)))
          await remove(group, m, 'the group was deleted')
        await db.delete(autoscalingGroups).where(eq(autoscalingGroups.id, group.id))
        return { done: true }
      }
      await tick(group).catch((error: Error) => log(group, 'autoscaling.scale.failed', error.message))
      return { next: 'start', delayMs: TICK_MS }
    },
  }
}
