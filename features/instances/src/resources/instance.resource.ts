import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { instanceKinds } from '../db/instances.schema'
import { requestAction } from '../services/instances/actions.service'
import { findInstance } from '../services/instances/instances.service'
import { launchInstance } from '../services/instances/launch.service'
import { describeInstance } from '../services/instances/network.service'

const input = z.object({
  name: z.string().min(1).max(255),
  instanceType: z.string().describe('A name from /v1/instance-types, such as t2.small'),
  imageId: z.string().describe('A public image, such as debian-12, or one of the project’s own'),
  kind: z.enum(instanceKinds).default('vm'),
  keyPairId: z.string().optional(),
  userData: z.string().max(16384).optional().describe('cloud-init user data'),
  subnetId: z.string().optional(),
  securityGroupIds: z.array(z.string()).default([]).describe('Security groups for its network interface; needs subnetId'),
  rootDiskGb: z.number().int().min(1).max(65536).optional().describe('The root disk in GB; the instance type’s when left out'),
})

const attributes = async (instance: NonNullable<Awaited<ReturnType<typeof findInstance>>>) => {
  const { privateIp, publicIp, nodeId } = await describeInstance(instance)
  return { privateIp, publicIp, nodeId }
}

registerResource({
  type: 'cloudhatch::compute::instance',
  uniqueName: false,
  description: 'A VM or container launched from an image',
  input,
  outputs: { id: 'The instance id', privateIp: 'Its address in the subnet', publicIp: 'Its elastic IP, if one points at it', nodeId: 'The node it runs on' },
  create: async (ctx, value) => {
    const result = await launchInstance(ctx.projectId, value, ctx.actor)
    if ('error' in result) throw new Error(String(result.error))
    return { id: result.instance.id, attributes: await attributes(result.instance) }
  },
  read: async (ctx, id) => {
    const i = await findInstance(ctx.projectId, id)
    if (!i || i.state === 'terminated') return undefined
    return {
      input: {
        name: i.name,
        instanceType: i.instanceType,
        imageId: i.imageId,
        kind: i.kind,
        keyPairId: i.keyPairId ?? undefined,
        userData: i.userData ?? undefined,
        subnetId: i.subnetId ?? undefined,
        securityGroupIds: i.securityGroupIds,
        rootDiskGb: i.rootDiskGb ?? undefined,
      },
      attributes: await attributes(i),
      ready: i.state === 'running',
      failed: i.state === 'failed' ? 'The instance failed to launch' : undefined,
    }
  },
  delete: async (ctx, id) => {
    if (await requestAction(ctx.projectId, id, 'terminate', ctx.actor)) return
    const i = await findInstance(ctx.projectId, id)
    if (i && i.state !== 'shutting-down' && i.state !== 'terminated') throw new Error(`A ${i.state} instance cannot terminate`)
  },
})
