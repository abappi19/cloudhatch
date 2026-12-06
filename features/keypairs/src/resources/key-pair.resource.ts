import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createKeyPair, deleteKeyPair, findKeyPair } from '../services/key-pairs.service'

const input = z.object({
  name: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[A-Za-z0-9._-]+$/),
  publicKey: z.string().optional().describe('An OpenSSH public key to import. Without one, a pair is generated.'),
})

registerResource({
  type: 'cloudhatch::compute::key-pair',
  description: 'An SSH key pair: an imported public key, or a generated pair',
  input,
  outputs: { id: 'The key pair id', fingerprint: 'The key fingerprint', publicKey: 'The OpenSSH public key' },
  replaceOn: ['name', 'publicKey'],
  create: async (ctx, value) => {
    const result = await createKeyPair(ctx.projectId, value.name, value.publicKey, ctx.actor)
    if (result === 'invalid') throw new Error('The public key is not an OpenSSH public key')
    if (result === 'taken') throw new Error(`A key pair named ${value.name} already exists`)
    return { id: result.id, attributes: { fingerprint: result.fingerprint, publicKey: result.publicKey } }
  },
  read: async (ctx, id) => {
    const key = await findKeyPair(ctx.projectId, id)
    if (!key) return undefined
    return { input: { name: key.name }, attributes: { fingerprint: key.fingerprint, publicKey: key.publicKey }, ready: true }
  },
  delete: async (ctx, id) => {
    await deleteKeyPair(ctx.projectId, id, ctx.actor)
  },
})
