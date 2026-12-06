import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { InstancesPost } from '@cloudhatch/incus'
import { enqueue } from '@cloudhatch/jobs'
import { IMAGE_SERVER, publicImages } from '../consts/public-images.const'
import { images } from '../db/images.schema'

const own = (projectId: string, id: string) =>
  db
    .select()
    .from(images)
    .where(and(eq(images.projectId, projectId), eq(images.id, id)))
    .get()

const shown = ({ projectId: _, nodeId: __, ...image }: typeof images.$inferSelect) => ({ ...image, public: false })
const shownPublic = ({ alias: _, ...image }: (typeof publicImages)[number]) => ({ ...image, public: true, status: 'available' as const })

/** The public images, then the project's own. */
export async function listImages(projectId: string) {
  const mine = await db.select().from(images).where(eq(images.projectId, projectId)).orderBy(images.createdAt)
  return [...publicImages.map(shownPublic), ...mine.map(shown)]
}

export async function findImage(projectId: string, id: string) {
  const image = publicImages.find((i) => i.id === id)
  if (image) return shownPublic(image)
  const mine = await own(projectId, id)
  return mine && shown(mine)
}

/**
 * Where an instance launched from image `id` gets it: the Incus `source`, and for a project's own image the
 * node that holds it, its arch and whether it's a VM's. Undefined when there's no such image or it isn't
 * available yet.
 *
 * ponytail: a project's image stays on the node it was made on, so its instances launch there; copy it to
 * other nodes when one fills up.
 */
export async function imageSource(projectId: string, id: string) {
  const image = publicImages.find((i) => i.id === id)
  if (image) return { source: { type: 'image', alias: image.alias, ...IMAGE_SERVER } satisfies InstancesPost['source'] }
  const mine = await own(projectId, id)
  if (mine?.status !== 'available' || !mine.fingerprint) return undefined
  return { source: { type: 'image', fingerprint: mine.fingerprint } satisfies InstancesPost['source'], nodeId: mine.nodeId, arch: mine.arch, vm: mine.vm }
}

/** Starts making an image from a stopped instance (the `image.create` job). */
export async function createImage(
  projectId: string,
  { name, description, instance, actor }: { name: string; description?: string; instance: { id: string; nodeId: string; vm: boolean }; actor: string },
) {
  const [image] = await db
    .insert(images)
    .values({ projectId, name, description, sourceInstanceId: instance.id, nodeId: instance.nodeId, vm: instance.vm })
    .returning()
  await enqueue({ kind: 'image.create', resourceType: 'image', resourceId: image!.id, projectId, actor })
  return shown(image!)
}

/** Starts deleting one of the project's images (the `image.delete` job). Returns 'public' for a public image. */
export async function deleteImage(projectId: string, id: string, actor: string) {
  if (publicImages.some((i) => i.id === id)) return 'public'
  const [image] = await db
    .update(images)
    .set({ status: 'deleting' })
    .where(and(eq(images.projectId, projectId), eq(images.id, id)))
    .returning()
  if (!image) return undefined
  await enqueue({ kind: 'image.delete', resourceType: 'image', resourceId: id, projectId, actor })
  return shown(image)
}
