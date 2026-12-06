import { Elysia } from 'elysia'
import { CONTENT_SECURITY_POLICY } from '../consts/exposure.const'

/**
 * Headers on every response: no framing, no MIME sniffing, no referrer to other sites, the console's CSP,
 * and HSTS once the request came over HTTPS. The API reference page at /openapi loads its viewer from a
 * CDN, so it is left without the CSP.
 */
export const securityHeaders = new Elysia({ name: 'security-headers' }).onRequest(({ request, set }) => {
  const url = new URL(request.url)
  set.headers['x-content-type-options'] = 'nosniff'
  set.headers['x-frame-options'] = 'DENY'
  set.headers['referrer-policy'] = 'strict-origin-when-cross-origin'
  if (url.pathname !== '/openapi') set.headers['content-security-policy'] = CONTENT_SECURITY_POLICY
  if (url.protocol === 'https:') set.headers['strict-transport-security'] = 'max-age=31536000'
})
