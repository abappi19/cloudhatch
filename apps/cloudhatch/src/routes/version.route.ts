import { Elysia } from 'elysia'
import { PROTOCOL } from '@cloudhatch/protocol/version'
import { version } from '../../package.json'

/**
 * GET /v1/version, open: what `cloudhatch upgrade` and a joining node check before they act. The version
 * of this build, and the agent protocols it accepts (this one and the one before).
 */
export const versionRoute = new Elysia().get('/v1/version', () => ({ version, protocol: { current: PROTOCOL, oldest: Math.max(1, PROTOCOL - 1) } }), {
  detail: { summary: "This control plane's version and the agent protocols it accepts" },
})
