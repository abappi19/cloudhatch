import type { CreateAccessKeyValues } from '../schemas/create-access-key.schema'
import { api, ok } from './api.service'

/** Makes an access key for the signed-in user. The answer holds the secret, the only time it's shown. */
export const createAccessKey = (_project: string, { name }: CreateAccessKeyValues) => ok(api.v1.iam['access-keys'].post(name ? { name } : {}))
