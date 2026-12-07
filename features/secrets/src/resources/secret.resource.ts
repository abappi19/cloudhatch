import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { addVersion, createSecret, deleteSecret, getSecret } from '../services/secrets.service'

const input = z.object({
  name: z
    .string()
    .regex(/^[A-Za-z0-9/_+=.@-]{1,256}$/)
    .describe('Letters, digits and / _ + = . @ -'),
  description: z.string().max(1024).optional(),
  value: z.string().min(1).max(65_536).describe('A change adds a new version'),
})

registerResource({
  type: 'cloudhatch::security::secret',
  description: 'A secret value, sealed at rest, with versions',
  input,
  outputs: { id: 'The secret id', name: 'The secret name', latestVersion: 'The version reads get' },
  replaceOn: ['name', 'description'],
  create: async (ctx, value) => {
    const secret = await createSecret(ctx.projectId, value, ctx.principal)
    if (secret === 'taken') throw new Error(`A secret named ${value.name} already exists`)
    return { id: secret.id, attributes: { name: secret.name, latestVersion: secret.latestVersion } }
  },
  // The value is never read back, so a change made outside the stack doesn't show as drift.
  read: async (ctx, id) => {
    const s = await getSecret(ctx.projectId, id)
    return s && { input: { name: s.name, description: s.description ?? undefined }, attributes: { name: s.name, latestVersion: s.latestVersion }, ready: true }
  },
  update: async (ctx, id, { value }) => {
    if (!(await addVersion(ctx.projectId, id, value, ctx.principal))) throw new Error('Secret not found')
  },
  delete: async (ctx, id) => {
    await deleteSecret(ctx.projectId, id, ctx.principal)
  },
})
