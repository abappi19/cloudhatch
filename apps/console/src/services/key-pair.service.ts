import { inProject } from '../queries/resource.query'
import type { CreateKeyPairValues } from '../schemas/create-key-pair.schema'
import { ok } from './api.service'

/** Imports a public key, or with none makes a new pair; then the answer holds the private key, the only time it's shown. */
export const createKeyPair = (project: string, { name, publicKey }: CreateKeyPairValues) =>
  ok(inProject(project)['key-pairs'].post({ name, ...(publicKey && { publicKey }) }))
