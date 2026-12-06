// Bun's WebSocket takes request headers, which the DOM type this repo also loads doesn't know about.
const BunWebSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket

/** Opens the agent websocket of node `nodeId` to the control plane at `url` (http(s) or ws(s)). */
export const connectAgent = (url: string, nodeId: string, secret: string) =>
  new BunWebSocket(`${url.replace(/^http/, 'ws').replace(/\/$/, '')}/v1/agent/connect`, { headers: { authorization: `Bearer ${nodeId}.${secret}` } })
