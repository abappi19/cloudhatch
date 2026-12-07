import type { ApiTokenValues } from '../schemas/api-token.schema'
import { api, ok } from './api.service'

/** Makes an API token for the signed-in user; the answer holds the token, the only time it's shown. */
export const createApiToken = (v: ApiTokenValues) => ok(api.v1.iam.tokens.post(v))
