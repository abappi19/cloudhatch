import { imageSource } from '@cloudhatch/feature-images'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import { incusOn } from '@cloudhatch/feature-nodes'
import { type Incus, IncusError } from '@cloudhatch/incus'
import type { Handler } from '@cloudhatch/jobs'
import { getInstance, setInstance } from '../instances/instances.service'
import { chooseNode } from '../placement.service'
import { POLL_MS, incusInstance, onNode, settled } from './steps.service'

const hasImage = (incus: Incus, fingerprint: string) =>
  incus.images.get(fingerprint).then(
    () => true,
    (error) => {
      if (error instanceof IncusError && error.code === 404) return false
      throw error
    },
  )

/**
 * `instance.create`: `start` places the instance on a node, `copy` pulls a project's own image there from
 * the node that holds it when it's missing (`copied` waits for that), `create` makes and starts it in Incus
 * (unless a run before a crash already did), `wait` waits for that. The key pair goes in as cloud-init vendor data, so
 * it lands beside the user's own user data.
 */
export const createInstance: Handler = async (job) => {
  const instance = await getInstance(job.resourceId)
  if (instance?.state !== 'pending') return { done: true } // terminated before it was made
  const type = findInstanceType(instance.instanceType)!
  const image = await imageSource(instance.projectId, instance.imageId)
  if (!image) throw new Error(`Image ${instance.imageId} is no longer available`)

  if (job.step === 'start') {
    if (!instance.nodeId) {
      const demand = { cpus: type.cpus, memoryMb: type.memoryMb, diskGb: type.diskGb, vm: instance.kind === 'vm', arch: image.arch ?? undefined }
      const nodeId = await chooseNode(instance.id, demand)
      if (!nodeId) {
        if (job.attempts + 1 >= job.maxAttempts) await setInstance(instance.id, { state: 'failed' })
        throw new Error(`No node has room for a ${type.name} ${instance.kind}`)
      }
      await setInstance(instance.id, { nodeId })
    }
    return { next: 'copy' }
  }

  return onNode(job, async (instance, incus) => {
    if (job.step === 'copy') {
      const fingerprint = 'fingerprint' in image.source ? image.source.fingerprint : undefined
      if (!fingerprint || !image.nodeId || image.nodeId === instance.nodeId || (await hasImage(incus, fingerprint))) return { next: 'create' }
      const from = incusOn(image.nodeId)
      const { environment } = await from.server()
      if (!environment.addresses?.length) throw new Error(`The Incus on node ${image.nodeId} doesn't listen on the network, so its images can't be copied`)
      const secret = String((await from.images.secret(fingerprint)).metadata?.secret)
      const pull = { server: `https://${environment.addresses[0]}`, fingerprint, secret, certificate: environment.certificate }
      return { next: 'copied', state: { ...job.state, operation: (await incus.images.pull(pull)).id } }
    }
    if (job.step === 'copied') return (await settled(incus, job)) ? { next: 'create' } : { next: 'copied', delayMs: POLL_MS }
    if (job.step === 'create') {
      if (await incusInstance(incus, instance.id)) return { next: 'wait', state: { ...job.state, operation: undefined } }
      const publicKey = job.state.publicKey as string | undefined
      const operation = await incus.instances.create({
        name: instance.id,
        type: instance.kind === 'vm' ? 'virtual-machine' : 'container',
        source: image.source,
        config: {
          'limits.cpu': String(type.cpus),
          'limits.memory': `${type.memoryMb}MiB`,
          ...(instance.userData ? { 'cloud-init.user-data': instance.userData } : {}),
          ...(publicKey ? { 'cloud-init.vendor-data': `#cloud-config\nssh_authorized_keys:\n  - ${publicKey}\n` } : {}),
        },
        devices: { root: { type: 'disk', path: '/', pool: 'default', size: `${type.diskGb}GiB` } },
        start: true,
      })
      return { next: 'wait', state: { ...job.state, operation: operation.id } }
    }
    if (!(await settled(incus, job))) return { next: 'wait', delayMs: POLL_MS }
    await setInstance(instance.id, { state: 'running' })
    return { done: true }
  })
}
