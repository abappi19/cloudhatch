import { Elysia } from 'elysia'
import { openRoutes } from '@cloudhatch/core/middlewares/guard'
import { HEARTBEAT_MS } from '@cloudhatch/protocol'
import { connectRoute } from './routes/v1/agent/connect.route'
import { nodesRoutes } from './routes/v1/nodes'
import { markSilentOffline } from './services/agents.service'

export { callAgent, heartbeatListeners, incusEventListeners, incusFor, incusOn } from './services/agents.service'
export { incusJoinFor, joinIncusCluster, type IncusJoin } from './services/incus-cluster.service'
export { registerLocalNode } from './services/join.service'

// Joining has only the join token, and the agent signs in with its node secret: both check their own.
openRoutes.add('POST /v1/nodes/join')
openRoutes.add('GET /v1/agent/connect')

let sweeper: ReturnType<typeof setInterval> | undefined

/** The cluster's nodes under /v1/nodes, the agents' websocket, and the sweep that marks silent nodes offline. */
export const nodesFeature = new Elysia({ name: 'nodes', prefix: '/v1' })
  .use(nodesRoutes)
  .use(connectRoute)
  .onStart(() => {
    sweeper = setInterval(() => markSilentOffline().catch((e) => console.error('Marking silent nodes offline failed:', e)), HEARTBEAT_MS)
  })
  .onStop(() => clearInterval(sweeper))
