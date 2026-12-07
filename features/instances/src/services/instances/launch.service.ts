import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { imageSource } from '@cloudhatch/feature-images'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { findKeyPair } from '@cloudhatch/feature-keypairs'
import { ensureDefaultNetwork, nicDevice } from '@cloudhatch/feature-vpcs'
import { enqueue } from '@cloudhatch/jobs'
import { instances } from '../../db/instances.schema'
import { instanceUsage, reserveQuota } from './quota.service'

export type Launch = {
  name: string
  kind: 'vm' | 'container'
  instanceType: string
  imageId: string
  keyPairId?: string
  userData?: string
  subnetId?: string
  /** Security groups for its NIC in `subnetId`. */
  securityGroupIds?: string[]
  /** The root disk in GB; the instance type's when left out. */
  rootDiskGb?: number
  /** Launching again with the same token returns the first instance instead of making another. */
  clientToken?: string
}

/**
 * Checks the request and saves the instance as `pending`, then queues `instance.create`, which places it and
 * makes it in Incus. Returns the instance, or the reason it can't launch.
 */
export async function launchInstance(projectId: string, launch: Launch, actor: string) {
  if (launch.clientToken) {
    const earlier = await db
      .select()
      .from(instances)
      .where(and(eq(instances.projectId, projectId), eq(instances.clientToken, launch.clientToken)))
      .get()
    if (earlier) return { instance: earlier }
  }
  const type = findInstanceType(launch.instanceType)
  if (!type) return { error: `There is no instance type ${launch.instanceType}` }
  const image = await imageSource(projectId, launch.imageId)
  if (!image) return { error: `Image ${launch.imageId} is not available` }
  if (image.vm !== undefined && image.vm !== (launch.kind === 'vm')) return { error: `Image ${launch.imageId} is for ${image.vm ? 'VMs' : 'containers'}` }
  const keyPair = launch.keyPairId ? await findKeyPair(projectId, launch.keyPairId) : undefined
  if (launch.keyPairId && !keyPair) return { error: `There is no key pair ${launch.keyPairId}` }
  if (launch.kind === 'vm') {
    // Incus lists the qemu driver only when QEMU and /dev/kvm work; a node not heard from yet (null) may still.
    const all = await db.select({ kvm: nodes.kvm, reason: nodes.kvmReason }).from(nodes)
    if (all.length && all.every((n) => n.kvm === false))
      return { error: `No node in this cluster can run VMs (${all[0]!.reason ?? 'no KVM'}). Launch a container instead.`, conflict: true }
  }
  if (launch.securityGroupIds?.length && !launch.subnetId) return { error: 'Security groups need a subnet' }
  let { subnetId, securityGroupIds } = launch
  let nic: Record<string, string> | undefined
  if (!subnetId) {
    // No network given: the project's default one, made now if this is the first launch. Its subnet is probably still
    // being made in Incus, so the create job builds the NIC and waits for it.
    const made = await ensureDefaultNetwork(projectId, actor)
    subnetId = made.subnetId
    securityGroupIds = [made.securityGroupId]
  } else {
    try {
      nic = await nicDevice(projectId, { subnetId, securityGroupIds })
    } catch (error) {
      return { error: String((error as { response?: unknown }).response ?? error) } // features/vpcs throws Elysia's status()
    }
  }

  const rootDiskGb = launch.rootDiskGb ?? type.diskGb
  const over = await reserveQuota(projectId, instanceUsage(type, rootDiskGb))
  if (over) return { error: `The project’s ${over} quota is used up` }
  const [instance] = await db
    .insert(instances)
    .values({ projectId, ...launch, subnetId, securityGroupIds, rootDiskGb })
    .returning()
  // The key and the NIC go in the job's state, so deleting the key pair before the instance is made changes nothing.
  await enqueue({
    kind: 'instance.create',
    resourceType: 'instance',
    resourceId: instance!.id,
    projectId,
    actor,
    state: { publicKey: keyPair?.publicKey, nic },
  })
  return { instance: instance! }
}
