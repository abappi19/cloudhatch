import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { contains, getVpc, parseCidr, parseIp } from '@cloudhatch/feature-vpcs'
import { loadBalancers, targetGroups } from '../../db/load-balancers.schema'
import type { HealthCheck, Target } from '../../types/load-balancer.type'
import { applyLoadBalancer } from '../load-balancers/apply.service'

export const listTargetGroups = (projectId: string) => db.select().from(targetGroups).where(eq(targetGroups.projectId, projectId))

export async function getTargetGroup(projectId: string, id: string) {
  const [group] = await db
    .select()
    .from(targetGroups)
    .where(and(eq(targetGroups.projectId, projectId), eq(targetGroups.id, id)))
  if (!group) throw status(404, `Target group ${id} not found`)
  return group
}

/** Every target must be an address in the group's VPC. */
function checkTargets(vpcCidr: string, targets: Target[]) {
  const vpc = parseCidr(vpcCidr)!
  const outside = targets.find((t) => {
    const ip = parseIp(t.address)
    return ip === undefined || !contains(vpc, { base: ip, prefix: 32 })
  })
  if (outside) throw status(400, `${outside.address} is not an address in the VPC's ${vpcCidr}.`)
}

export async function createTargetGroup(
  projectId: string,
  {
    vpcId,
    name,
    protocol,
    port,
    healthCheck = {},
    targets = [],
  }: { vpcId: string; name: string; protocol: 'tcp' | 'http'; port: number; healthCheck?: HealthCheck; targets?: Target[] },
  actor: string,
) {
  const vpc = await getVpc(projectId, vpcId)
  checkTargets(vpc.cidrBlock, targets)
  const [taken] = await db
    .select()
    .from(targetGroups)
    .where(and(eq(targetGroups.projectId, projectId), eq(targetGroups.name, name)))
  if (taken) throw status(409, `A target group named ${name} exists already.`)
  const [group] = await db.insert(targetGroups).values({ projectId, vpcId, name, protocol, port, healthCheck, targets }).returning()
  await recordActivity({ projectId, resourceType: 'target-group', resourceId: group!.id, action: 'target-group.create.done', actor })
  return group!
}

/** The load balancers whose listeners or rules send traffic to the group. */
const usedBy = async (projectId: string, groupId: string) =>
  (await db.select().from(loadBalancers).where(eq(loadBalancers.projectId, projectId))).filter((lb) =>
    lb.listeners.some((l) => l.targetGroupId === groupId || l.rules?.some((r) => r.targetGroupId === groupId)),
  )

/**
 * Replaces the group's targets and reapplies every load balancer that uses it. The autoscaler calls this
 * when it registers or removes instances.
 */
export async function setTargets(projectId: string, id: string, targets: Target[], actor: string) {
  const group = await getTargetGroup(projectId, id)
  checkTargets((await getVpc(projectId, group.vpcId)).cidrBlock, targets)
  const [saved] = await db.update(targetGroups).set({ targets }).where(eq(targetGroups.id, id)).returning()
  await recordActivity({ projectId, resourceType: 'target-group', resourceId: id, action: 'target-group.targets.done', actor })
  for (const lb of await usedBy(projectId, id)) await applyLoadBalancer(lb, actor)
  return saved!
}

export async function deleteTargetGroup(projectId: string, id: string, actor: string) {
  await getTargetGroup(projectId, id)
  const [lb] = await usedBy(projectId, id)
  if (lb) throw status(409, `Load balancer ${lb.id} still uses the target group.`)
  await db.delete(targetGroups).where(eq(targetGroups.id, id))
  await recordActivity({ projectId, resourceType: 'target-group', resourceId: id, action: 'target-group.delete.done', actor })
}
