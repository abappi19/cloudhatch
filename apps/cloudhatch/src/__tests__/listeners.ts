import { Elysia } from 'elysia'
import { agentListener, joinListener } from '@cloudhatch/feature-nodes'
import { agentListenerTls } from '@cloudhatch/feature-pki'

/** The agents' listeners as serve runs them, on the ports vitest.config.ts picks. Returns how to stop them. */
export const AGENT_URL = `wss://localhost:${process.env.CLOUDHATCH_AGENT_PORT}`
export async function startListeners() {
  const tls = await agentListenerTls()
  const agent = new Elysia().use(agentListener).listen({ port: Number(process.env.CLOUDHATCH_AGENT_PORT), tls })
  const joining = new Elysia().use(joinListener).listen({ port: Number(process.env.CLOUDHATCH_JOIN_PORT), tls: { cert: tls.cert, key: tls.key } })
  // Not awaited: under Vitest the promise Bun's stop returns never settles.
  return () => {
    agent.server?.stop(true)
    joining.server?.stop(true)
  }
}
