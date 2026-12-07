import { Elysia } from 'elysia'
import { HEARTBEAT_MS } from '@cloudhatch/protocol'
import { connectRoute } from './routes/v1/agent/connect.route'
import { nodesRoutes } from './routes/v1/nodes'
import { joinRoute } from './routes/v1/nodes/join.route'
import { caRoute } from './routes/v1/pki/ca.route'
import { markSilentOffline } from './services/agents.service'

export { callAgent, heartbeatListeners, incusEventListeners, incusFor, incusOn } from './services/agents.service'
export { incusJoinFor, joinIncusCluster, type IncusJoin } from './services/incus-cluster.service'
export { registerLocalNode } from './services/join.service'
export { removalChecks } from './services/removal.service'

let sweeper: ReturnType<typeof setInterval> | undefined

/** The cluster's nodes under /v1/nodes, and the sweep that marks silent nodes offline. */
export const nodesFeature = new Elysia({ name: 'nodes', prefix: '/v1' })
  .use(nodesRoutes)
  .onStart(() => {
    sweeper = setInterval(() => markSilentOffline().catch((e) => console.error('Marking silent nodes offline failed:', e)), HEARTBEAT_MS)
  })
  .onStop(() => clearInterval(sweeper))

/**
 * What the agent listener answers (CLOUDHATCH_AGENT_PORT, client certificates from the internal CA only):
 * the agents' websocket, and /health for `cloudhatch status` on a node. Nothing else is reachable there.
 */
export const agentListener = new Elysia({ prefix: '/v1' }).use(connectRoute).get('/health', () => 'ok')

/**
 * What the join listener answers (CLOUDHATCH_JOIN_PORT, the internal CA's server certificate, no client
 * certificate): the CA, and joining. Nothing else is reachable there.
 */
export const joinListener = new Elysia({ prefix: '/v1' }).use(caRoute).use(new Elysia({ prefix: '/nodes' }).use(joinRoute))
