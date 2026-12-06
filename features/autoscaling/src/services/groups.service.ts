import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { recordActivity } from '@cloudhatch/feature-activity'
import { enqueue } from '@cloudhatch/jobs'
import { type AutoscalingGroup, autoscalingGroups, autoscalingInstances } from '../db/autoscaling.schema'

type Settings = Omit<AutoscalingGroup, 'id' | 'projectId' | 'status' | 'lastScaledAt' | 'createdAt'>
export type NewGroup = Pick<Settings, 'name' | 'launchTemplate' | 'minSize' | 'maxSize' | 'targetValue'> & Partial<Settings>
export type GroupChange = Partial<Omit<Settings, 'name' | 'targetGroupId'>>

/** A group as the API shows it: without its launch template's user data, which often holds secrets. */
export const shownGroup = <G extends Pick<AutoscalingGroup, 'launchTemplate'>>({ launchTemplate: { userData: _, ...launchTemplate }, ...group }: G) => ({
  ...group,
  launchTemplate,
})

export const listGroups = (projectId: string) =>
  db.select().from(autoscalingGroups).where(eq(autoscalingGroups.projectId, projectId)).orderBy(autoscalingGroups.name)

/** The group with its instances. */
export async function findGroup(projectId: string, id: string) {
  const group = await db
    .select()
    .from(autoscalingGroups)
    .where(and(eq(autoscalingGroups.projectId, projectId), eq(autoscalingGroups.id, id)))
    .get()
  if (!group) return undefined
  const instances = await db
    .select({ instanceId: autoscalingInstances.instanceId, status: autoscalingInstances.status, launchedAt: autoscalingInstances.createdAt })
    .from(autoscalingInstances)
    .where(eq(autoscalingInstances.groupId, id))
  return { ...group, instances }
}

const sizesOk = ({ minSize, maxSize, desiredCapacity }: Pick<AutoscalingGroup, 'minSize' | 'maxSize' | 'desiredCapacity'>) =>
  minSize <= desiredCapacity && desiredCapacity <= maxSize

const log = (projectId: string, resourceId: string, action: string, actor: string) =>
  recordActivity({ projectId, resourceType: 'autoscaling-group', resourceId, action, actor })

/** Saves the group and starts its scaling job. Returns 'taken' for a name in use, 'sizes' unless min ≤ desired ≤ max. */
export async function createGroup(projectId: string, group: NewGroup, actor: string) {
  const values = { ...group, desiredCapacity: group.desiredCapacity ?? group.minSize, projectId }
  if (!sizesOk(values)) return 'sizes'
  if (
    await db
      .select({ id: autoscalingGroups.id })
      .from(autoscalingGroups)
      .where(and(eq(autoscalingGroups.projectId, projectId), eq(autoscalingGroups.name, group.name)))
      .get()
  )
    return 'taken'
  const [saved] = await db.insert(autoscalingGroups).values(values).returning()
  await enqueue({ kind: 'autoscaling.scale', resourceType: 'autoscaling-group', resourceId: saved!.id, projectId, actor })
  await log(projectId, saved!.id, 'autoscaling-group.create', actor)
  return saved!
}

/** Changes sizes or the policy; the job acts on it at its next tick. Returns 'sizes' unless min ≤ desired ≤ max. */
export async function updateGroup(projectId: string, id: string, change: GroupChange, actor: string) {
  const group = await findGroup(projectId, id)
  if (!group || group.status === 'deleting') return undefined
  if (!sizesOk({ ...group, ...change })) return 'sizes'
  const [saved] = await db.update(autoscalingGroups).set(change).where(eq(autoscalingGroups.id, id)).returning()
  await log(projectId, id, 'autoscaling-group.update', actor)
  return saved
}

/** Marks the group for deletion and wakes its job, which terminates the instances, then removes the group. */
export async function deleteGroup(projectId: string, id: string, actor: string) {
  const [marked] = await db
    .update(autoscalingGroups)
    .set({ status: 'deleting' })
    .where(and(eq(autoscalingGroups.projectId, projectId), eq(autoscalingGroups.id, id)))
    .returning()
  if (!marked) return undefined
  await db
    .update(jobs)
    .set({ runAt: new Date() })
    .where(and(eq(jobs.resourceId, id), eq(jobs.status, 'queued')))
  await log(projectId, id, 'autoscaling-group.delete', actor)
  return marked
}
