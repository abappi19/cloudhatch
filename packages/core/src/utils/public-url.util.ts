import { env } from '../consts/env.const'

/** The console and API's public address, without a trailing slash: CLOUDHATCH_PUBLIC_URL, else the origin `request` came in on. */
export const publicUrl = (request: Request, configured = env.CLOUDHATCH_PUBLIC_URL) => (configured ?? new URL(request.url).origin).replace(/\/$/, '')
