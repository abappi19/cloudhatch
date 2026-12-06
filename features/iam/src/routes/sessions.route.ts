import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { SESSION_COOKIE } from '../consts/auth.const'
import { record } from '../services/activity.service'
import { login, logout } from '../services/login.service'
import { sameOrigin } from '../utils/origin.util'

// POST is open (index.ts adds it to the guard's open routes): it is how a user signs in.
export const sessionsRoute = new Elysia()
  .use(guard)
  .post(
    '/sessions',
    async ({ body, cookie, server, request, status }) => {
      // A browser always sends Origin here; one from another site is a login CSRF. Clients outside a browser send none.
      if (request.headers.get('origin') && !sameOrigin(request)) return status(403, { message: 'Sign in from the cloudhatch console.' })
      const result = await login(body, server?.requestIP(request)?.address ?? '')
      if (!result.ok) {
        if (result.reason === 'locked') return status(429, { message: 'Too many failed sign-ins. Try again in 15 minutes.' })
        if (result.reason === 'totp-needed') return status(401, { message: 'Enter the code from your authenticator app.', totp: true })
        return status(401, { message: 'Wrong username, password or code.' })
      }
      cookie[SESSION_COOKIE]!.set({ value: result.token, httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: result.expiresAt })
      const user = result.user
      await record(
        { kind: 'user', id: user.id, admin: user.admin, via: 'session', credentialId: '' },
        { resourceType: 'user', resourceId: user.id, action: 'user.sign-in' },
      )
      return user
    },
    {
      body: t.Object({ username: t.String({ maxLength: 64 }), password: t.String({ maxLength: 1024 }), code: t.Optional(t.String({ maxLength: 6 })) }),
      detail: { summary: 'Sign in', description: 'Sets the session cookie. Users with TOTP on also send `code`.' },
    },
  )
  .delete(
    '/sessions',
    async ({ principal, cookie }) => {
      if (principal?.kind === 'user' && principal.via === 'session') await logout(principal.credentialId)
      cookie[SESSION_COOKIE]!.remove()
      return { ok: true }
    },
    { detail: { summary: 'Sign out' } },
  )
