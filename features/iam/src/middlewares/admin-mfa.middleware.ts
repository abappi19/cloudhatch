import { Elysia } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { TOTP_GRACE_MS } from '../consts/auth.const'
import { getUser } from '../services/users.service'

/** What a cluster admin without TOTP may still do once their grace is over: see who they are, set up TOTP, sign out. */
export const allowedWithoutTotp = (method: string, path: string) =>
  path === '/v1/iam/me' || path.startsWith('/v1/iam/totp') || (method === 'DELETE' && path === '/v1/iam/sessions')

/** When a cluster admin must have turned TOTP on: TOTP_GRACE_MS after the account was made. */
export const totpRequiredBy = (user: { createdAt: Date }) => new Date(user.createdAt.getTime() + TOTP_GRACE_MS)

/**
 * Cluster admins must use TOTP. A new admin may work without it for a grace period, so the console's
 * first sign-in can lead them to set it up; after that, until they do, only the calls above answer.
 * Every way of signing in counts (session, API token, access key), so a token can't get round it.
 */
export const adminMfa = new Elysia({ name: 'admin-mfa' }).onBeforeHandle({ as: 'global' }, async (context) => {
  const principal = (context as { principal?: Principal | null }).principal
  if (principal?.kind !== 'user' || !principal.admin || allowedWithoutTotp(context.request.method, new URL(context.request.url).pathname)) return undefined
  const user = await getUser(principal.id)
  if (!user || user.totpEnabled || totpRequiredBy(user).getTime() > Date.now()) return undefined
  return context.status(403, { message: 'Turn on TOTP for your account first: cluster admins need it.', totp: true })
})
