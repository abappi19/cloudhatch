// ponytail: read here until core's env checks it with the rest. An SMTP URL such as
// smtp://user:pass@smtp.example.com:587; unset means sending straight to each recipient's MX on port 25,
// which most home connections block and many receivers distrust: use a relay there.
export const SMTP_RELAY = process.env.CLOUDHATCH_SMTP_RELAY || undefined

/** Messages a day per project, counting each recipient, until a cluster admin sets another limit. */
export const DEFAULT_DAILY_LIMIT = 200
export const MAX_RECIPIENTS = 50
/** The TXT record that proves a project owns a domain: `<prefix>.<domain>`. */
export const VERIFY_PREFIX = '_cloudhatch-verify'
export const DKIM_SELECTOR = 'cloudhatch'
/** A pending domain is checked this often, for this long, then fails. */
export const VERIFY_EVERY_MS = 5 * 60_000
export const VERIFY_FOR_MS = 72 * 3_600_000
