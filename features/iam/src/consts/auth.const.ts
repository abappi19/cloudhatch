import { t } from 'elysia'

/** The console's session cookie. */
export const SESSION_COOKIE = 'cloudhatch_session'
export const SESSION_MS = 12 * 60 * 60 * 1000

/** The session cookie's value and attributes: HTTP-only, HTTPS-only, never sent from another site. */
export const sessionCookie = (session: { token: string; expiresAt: Date }) =>
  ({ value: session.token, httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: session.expiresAt }) as const

/** Failed sign-ins in a row before an address is locked out of a username, and for how long. */
export const LOGIN_FAILURES = 5
export const LOCKOUT_MS = 15 * 60 * 1000

/** How far a SigV4 request's `x-amz-date` may be from the server's clock, as AWS allows. */
export const SIGV4_SKEW_MS = 15 * 60 * 1000

export const Username = t.String({ pattern: '^[a-z0-9][a-z0-9._-]{1,62}$', description: 'Lower-case letters, digits, dots, dashes and underscores' })
export const Password = t.String({ minLength: 12, maxLength: 1024 })
