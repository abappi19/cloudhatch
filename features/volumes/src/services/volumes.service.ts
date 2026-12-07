import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { checkQuota } from '@cloudhatch/feature-projects'
import { enqueue } from '@cloudhatch/jobs'
import { type Volume, volumes } from '../db/volumes.schema'
import { volumeNode } from './placement.service'

type Limits = { readLimit?: string | null; writeLimit?: string | null }

export const listVolumes = (projectId: string) => db.select().from(volumes).where(eq(volumes.projectId, projectId)).orderBy(volumes.name)

export async function getVolume(projectId: string, id: string) {
  const volume = await db
    .select()
    .from(volumes)
    .where(and(eq(volumes.projectId, projectId), eq(volumes.id, id)))
    .get()
  if (!volume) throw status(404, 'Volume not found')
  return volume
}

/** Saves `set` on the volume (its new status, and what changes) and queues the job `kind` that does it. */
export async function change(volume: Volume, kind: string, set: Partial<Volume>, actor: string) {
  const [saved] = await db.update(volumes).set(set).where(eq(volumes.id, volume.id)).returning()
  await enqueue({ kind, resourceType: 'volume', resourceId: volume.id, projectId: volume.projectId, actor })
  return saved!
}

/** Makes a volume on the node of instance `instanceId` when given, so it can attach there, else on one the scheduler picks. */
export async function createVolume(
  projectId: string,
  { name, sizeGib, instanceId, ...rest }: { name: string; sizeGib: number; instanceId?: string; format?: Volume['format'] } & Limits,
  actor: string,
) {
  const taken = await db
    .select({ id: volumes.id })
    .from(volumes)
    .where(and(eq(volumes.projectId, projectId), eq(volumes.name, name)))
    .get()
  if (taken) throw status(409, `A volume named ${name} already exists`)
  const nodeId = await volumeNode(projectId, sizeGib, instanceId, rest.format)
  if (!(await checkQuota(projectId, 'diskGb', sizeGib))) throw status(403, `${sizeGib} GiB more would pass the project's disk quota`)
  const [volume] = await db
    .insert(volumes)
    .values({ projectId, name, sizeGib, nodeId, ...rest })
    .returning()
  await enqueue({ kind: 'volume.create', resourceType: 'volume', resourceId: volume!.id, projectId, actor })
  return volume!
}

/** Grows the volume or changes its limits, attached or not. Incus can't shrink a block volume, so neither can this. */
export async function updateVolume(projectId: string, id: string, changes: { sizeGib?: number } & Limits, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status !== 'available' && volume.status !== 'in-use') throw status(409, `The volume is ${volume.status}`)
  const grow = (changes.sizeGib ?? volume.sizeGib) - volume.sizeGib
  if (grow < 0) throw status(400, `The volume is ${volume.sizeGib} GiB and can only grow`)
  if (grow > 0 && !(await checkQuota(projectId, 'diskGb', grow))) throw status(403, `${grow} GiB more would pass the project's disk quota`)
  return change(volume, 'volume.update', { status: 'updating', ...changes }, actor)
}

export async function deleteVolume(projectId: string, id: string, actor: string) {
  const volume = await getVolume(projectId, id)
  if (volume.status === 'in-use') throw status(409, `Detach the volume from ${volume.instanceId} first`)
  if (volume.status !== 'available' && volume.status !== 'error') throw status(409, `The volume is ${volume.status}`)
  return change(volume, 'volume.delete', { status: 'deleting' }, actor)
}
