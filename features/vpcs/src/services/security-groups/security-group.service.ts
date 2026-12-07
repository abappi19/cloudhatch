import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { securityGroups } from '../../db/security-groups.schema'
import type { SecurityGroupRule } from '../../types/security-group.type'
import { checkRule } from '../../utils/acl.util'
import { getVpc } from '../vpcs/vpc.service'
import { firstUser } from '../vpcs/users.service'

type Rules = { ingress?: SecurityGroupRule[]; egress?: SecurityGroupRule[] }

/** A new group allows all egress and no ingress, as on the big clouds. */
const ALL_EGRESS: SecurityGroupRule[] = [{ protocol: 'all', cidrBlock: '0.0.0.0/0' }]

function check(rules: Rules) {
  const problem = [...(rules.ingress ?? []), ...(rules.egress ?? [])].map(checkRule).find(Boolean)
  if (problem) throw status(400, problem)
}

export const listSecurityGroups = (projectId: string) => db.select().from(securityGroups).where(eq(securityGroups.projectId, projectId))

export async function getSecurityGroup(projectId: string, id: string) {
  const [group] = await db
    .select()
    .from(securityGroups)
    .where(and(eq(securityGroups.projectId, projectId), eq(securityGroups.id, id)))
  if (!group) throw status(404, 'Security group not found')
  return group
}

/** The group, unless it is being deleted: nothing may change it or attach to it then. */
export async function liveSecurityGroup(projectId: string, id: string) {
  const group = await getSecurityGroup(projectId, id)
  if (group.status === 'deleting') throw status(409, `Security group ${id} is being deleted.`)
  return group
}

const apply = (projectId: string, id: string, actor: string) =>
  enqueue({ kind: 'security-group.apply', resourceType: 'security-group', resourceId: id, projectId, actor })

export async function createSecurityGroup(
  projectId: string,
  { vpcId, name, description = '', ingress = [], egress = ALL_EGRESS }: { vpcId: string; name: string; description?: string } & Rules,
  actor: string,
) {
  await getVpc(projectId, vpcId)
  check({ ingress, egress })
  const [taken] = await db
    .select()
    .from(securityGroups)
    .where(and(eq(securityGroups.vpcId, vpcId), eq(securityGroups.name, name)))
  if (taken) throw status(409, `A security group named ${name} exists in this VPC already.`)
  const [group] = await db.insert(securityGroups).values({ projectId, vpcId, name, description, ingress, egress }).returning()
  await apply(projectId, group!.id, actor)
  return group!
}

/** Replaces the group's rules; the job rewrites its ACL, which changes every NIC it is attached to. */
export async function setRules(projectId: string, id: string, rules: Required<Rules>, actor: string) {
  await liveSecurityGroup(projectId, id)
  check(rules)
  const [group] = await db
    .update(securityGroups)
    .set({ ...rules, status: 'pending' })
    .where(eq(securityGroups.id, id))
    .returning()
  await apply(projectId, id, actor)
  return group!
}

export async function deleteSecurityGroup(projectId: string, id: string, actor: string) {
  const group = await getSecurityGroup(projectId, id)
  if (group.status === 'deleting') return group // its job is queued already
  const user = await firstUser('security-group', id)
  if (user) throw status(409, `The security group is still used by ${user}.`)
  await db.update(securityGroups).set({ status: 'deleting' }).where(eq(securityGroups.id, id))
  await enqueue({ kind: 'security-group.delete', resourceType: 'security-group', resourceId: id, projectId, actor })
  return { ...group, status: 'deleting' as const }
}
