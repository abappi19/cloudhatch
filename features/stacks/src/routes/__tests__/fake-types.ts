import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'

/** The fake cloud the stack tests apply to: each resource with its input, ready on its second read, gone a read after delete. */
export const cloud = new Map<string, { type: string; input: Record<string, unknown>; reads: number; deleting?: boolean }>()
let made = 0

function fake(
  type: string,
  input: z.ZodObject,
  outputs: Record<string, string>,
  opts: { replaceOn?: string[]; update?: boolean; attributes?: (id: string) => Record<string, unknown> } = {},
) {
  registerResource({
    type,
    description: type,
    input,
    outputs,
    replaceOn: opts.replaceOn,
    create: async (_ctx, value) => {
      if (value.name === 'boom') throw new Error('The project is over its quota.')
      const id = `${type.split('::').at(-1)}-${++made}`
      cloud.set(id, { type, input: value, reads: 0 })
      return { id, attributes: {} }
    },
    read: async (_ctx, id) => {
      const r = cloud.get(id)
      if (!r) return undefined
      if (r.deleting) cloud.delete(id)
      r.reads++
      return { input: r.input, attributes: opts.attributes?.(id) ?? {}, ready: r.reads > 1 }
    },
    update:
      opts.update === false
        ? undefined
        : async (_ctx, id, value) => {
            cloud.get(id)!.input = value
          },
    delete: async (_ctx, id) => {
      cloud.get(id)!.deleting = true
    },
  })
}

fake('test::network::vpc', z.object({ name: z.string(), cidrBlock: z.string() }), {}, { replaceOn: ['cidrBlock'] })
fake('test::network::subnet', z.object({ name: z.string(), vpcId: z.string(), cidrBlock: z.string() }), {}, { replaceOn: ['vpcId', 'cidrBlock'] })
fake('test::network::security-group', z.object({ name: z.string(), vpcId: z.string(), ports: z.array(z.number()).default([]) }), {}, { replaceOn: ['vpcId'] })
fake('test::compute::key-pair', z.object({ name: z.string(), publicKey: z.string() }), { fingerprint: 'The fingerprint' }, { update: false })
fake(
  'test::compute::instance',
  z.object({ name: z.string(), subnetId: z.string(), securityGroupIds: z.array(z.string()), keyPairId: z.string(), instanceType: z.string() }),
  { privateIp: 'Its address in the subnet' },
  { replaceOn: ['subnetId', 'keyPairId'], attributes: () => ({ privateIp: '10.0.1.5' }) },
)
