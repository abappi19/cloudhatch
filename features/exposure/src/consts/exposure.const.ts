import acme from 'acme-client'

export const ACME_DIRECTORY = acme.directory.letsencrypt.production
/** A certificate is renewed when it has less than this left (Let's Encrypt's are good for 90 days). */
export const RENEW_BEFORE_MS = 30 * 24 * 60 * 60 * 1000
export const RENEW_CHECK_MS = 60 * 60 * 1000

/** Requests per minute, per client address and per signed-in principal. */
export const RATE_PER_IP = 600
export const RATE_PER_PRINCIPAL = 1200
export const RATE_WINDOW_MS = 60 * 1000

// The console is a same-origin single-page app: its scripts, styles and API calls all come from here.
// Inline styles are allowed for the component library's style attributes.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')
