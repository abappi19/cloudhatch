import { Elysia } from 'elysia'
import { agentListener, joinListener } from '@cloudhatch/feature-nodes'
import { agentListenerTls } from '@cloudhatch/feature-pki'

/** The agents' listeners as serve runs them, on the ports vitest.config.ts sets. Returns how to stop them. */
export async function startListeners() {
  const tls = await agentListenerTls()
  const agent = new Elysia().use(agentListener).listen({ port: 19444, tls })
  const joining = new Elysia().use(joinListener).listen({ port: 19445, tls: { cert: tls.cert, key: tls.key } })
  // Not awaited: under Vitest the promise Bun's stop returns never settles.
  return () => {
    agent.server?.stop(true)
    joining.server?.stop(true)
  }
}
