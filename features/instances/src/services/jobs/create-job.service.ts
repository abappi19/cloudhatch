import { imageSource } from '@cloudhatch/feature-images'
import { networkReady, nicDevice } from '@cloudhatch/feature-vpcs'
import { findInstanceType } from '@cloudhatch/feature-instance-types'
import type { Handler } from '@cloudhatch/jobs'
import { getInstance, setInstance } from '../instances/instances.service'
import { markTerminated, rootDisk } from '../instances/quota.service'
import { chooseNode } from '../placement.service'
import { vendorData } from '../../utils/cloud-init.util'
import { POLL_MS, ended, incusInstance, onNode, settled } from './steps.service'

/**
 * `instance.create`: `start` places the instance on a node, `create` makes and starts it in Incus (unless a
 * run before a crash already did), `wait` waits for that. The key pair goes in as cloud-init vendor data, so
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
      const demand = { cpus: type.cpus, memoryMb: type.memoryMb, diskGb: rootDisk(instance), vm: instance.kind === 'vm', arch: image.arch ?? undefined }
      const nodeId = await chooseNode(demand)
      if (!nodeId) {
        if (job.attempts + 1 >= job.maxAttempts) await markTerminated(instance.id) // as a launch that fails is, giving its quota back
        throw new Error(`No node has room for a ${type.name} ${instance.kind}`)
      }
      await setInstance(instance.id, { nodeId })
    }
    return { next: 'create' }
  }

  return onNode(job, async (instance, incus) => {
    if (job.step === 'create') {
      if (await incusInstance(incus, instance.id)) return { next: 'wait', state: { ...job.state, operation: undefined } }
      let nic = job.state.nic as Record<string, string> | undefined
      if (!nic && instance.subnetId) {
        // The default network is made with the launch: wait until Incus has its subnet and groups.
        if (!(await networkReady(instance.projectId, instance.subnetId, instance.securityGroupIds))) return { next: 'create', delayMs: POLL_MS }
        nic = await nicDevice(instance.projectId, { subnetId: instance.subnetId, securityGroupIds: instance.securityGroupIds })
      }
      const publicKey = job.state.publicKey as string | undefined
      const operation = await incus.instances.create({
        name: instance.id,
        type: instance.kind === 'vm' ? 'virtual-machine' : 'container',
        source: image.source,
        config: {
          'limits.cpu': String(type.cpus),
          'limits.memory': `${type.memoryMb}MiB`,
          ...(instance.kind === 'vm' && image.noSecureboot ? { 'security.secureboot': 'false' } : {}),
          ...(instance.userData ? { 'cloud-init.user-data': instance.userData } : {}),
          ...(publicKey ? { 'cloud-init.vendor-data': vendorData(publicKey, image.family) } : {}),
        },
        devices: {
          root: { type: 'disk', path: '/', pool: 'default', size: `${rootDisk(instance)}GiB` },
          ...(nic ? { eth0: nic } : {}), // in its subnet, else the profile's network
        },
        start: true,
      })
      return { next: 'wait', state: { ...job.state, operation: operation.id } }
    }
    if (!(await settled(incus, job))) return { next: 'wait', delayMs: POLL_MS }
    await ended(incus, instance.id, 'Running')
    await setInstance(instance.id, { state: 'running' })
    return { done: true }
  })
}
