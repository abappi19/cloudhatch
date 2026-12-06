/**
 * Whether a browser request came from this site: its Origin names the same host the request was sent to.
 * Session cookies are SameSite=Strict too; this stops a cross-site form or script on an older browser, or
 * a sibling subdomain.
 */
export const sameOrigin = (request: Request) => {
  const origin = request.headers.get('origin')
  if (!origin || origin === 'null') return false
  const host = request.headers.get('host') ?? new URL(request.url).host
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/** Methods that change nothing, which a cookie may sign in without an Origin check. */
export const isSafeMethod = (method: string) => method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
