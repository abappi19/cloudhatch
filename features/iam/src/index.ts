import { Elysia } from 'elysia'
import { authenticators, openRoutes } from '@cloudhatch/core/middlewares/guard'
import { adminMfa } from './middlewares/admin-mfa.middleware'
import { routes } from './routes'
import { authenticateSigV4, keepSignedBody } from './services/auth/sigv4.service'
import { authenticateToken } from './services/auth/token.service'

// Plugs users into the guard: sessions and API tokens, then SigV4 access keys. An external identity
// provider (OIDC) would be one more authenticator here, mapping its subject to a user.
authenticators.push(authenticateToken, authenticateSigV4)
openRoutes.add('POST /v1/iam/sessions')

export const iam = new Elysia({ name: 'feature-iam' }).onRequest(keepSignedBody).use(adminMfa).use(routes)

export { projectMembers, roles, users, type Role } from './db/iam.schema'
export { Password, SESSION_COOKIE, sessionCookie, Username } from './consts/auth.const'
export { startSession } from './services/login.service'
export { record, type Change } from './services/activity.service'
export { seal, unseal } from './services/seal.service'
export { principalFromAccessKey } from './services/auth/access-key.service'
export {
  accessKeySecret,
  accessKeysDeleted,
  createAccessKey,
  createToken,
  deleteAccessKey,
  deleteToken,
  listAccessKeys,
  listTokens,
} from './services/credentials.service'
export { createServiceAccount, createUser, deleteUser, getUser } from './services/users.service'
export { isClusterAdmin as isAdmin } from '@cloudhatch/core/middlewares/guard'
export { allowedWithoutTotp, totpRequiredBy } from './middlewares/admin-mfa.middleware'
