import { Elysia } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { getUser } from '@cloudhatch/feature-iam'
import { getExposure } from '../services/settings.service'

// What a cluster admin without TOTP may still do in public mode: see who they are, set up TOTP, sign out.
const allowedWithoutTotp = (method: string, path: string) =>
  path === '/v1/iam/me' || path.startsWith('/v1/iam/totp') || (method === 'DELETE' && path === '/v1/iam/sessions')

/**
 * While cloudhatch is exposed publicly: the admin token from the environment is refused, and a cluster
 * admin must turn TOTP on before doing anything else.
 */
export const publicMode = new Elysia({ name: 'public-mode' }).onBeforeHandle({ as: 'global' }, async (context) => {
  const principal = (context as { principal?: Principal | null }).principal
  if (!principal || !(await getExposure())?.public) return undefined
  if (principal.kind === 'admin') return context.status(403, { message: 'The admin token is off while cloudhatch is exposed publicly. Sign in as a user.' })
  if (!principal.admin || allowedWithoutTotp(context.request.method, new URL(context.request.url).pathname)) return undefined
  if (!(await getUser(principal.id))?.totpEnabled)
    return context.status(403, { message: 'Turn on TOTP for your account first: cluster admins need it while cloudhatch is exposed publicly.', totp: true })
  return undefined
})
