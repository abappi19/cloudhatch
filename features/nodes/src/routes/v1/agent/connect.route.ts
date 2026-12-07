import { Elysia } from 'elysia'
import { AgentFrame } from '@cloudhatch/protocol'
import { onClose, onFrame } from '../../../services/agents.service'
import { authenticateNode } from '../../../services/join.service'

/** GET /v1/agent/connect: the websocket each node's agent keeps open. It signs in with the node's secret. */
export const connectRoute = new Elysia()
  .resolve(async ({ headers, status }) => {
    const node = await authenticateNode(headers.authorization)
    return node ? { node } : status(401)
  })
  .ws('/agent/connect', {
    body: AgentFrame,
    // Elysia sends back what `message` returns, so these return nothing. `ws.raw` is the same object for the
    // whole connection; the wrapper around it is not.
    async message(ws, frame) {
      await onFrame(ws.data.node.id, ws.raw, frame)
    },
    async close(ws) {
      await onClose(ws.data.node.id, ws.raw)
    },
  })
