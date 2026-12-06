// Bun's WebSocket takes request headers and TLS options, which the DOM type this repo also loads doesn't know about.
type Tls = { ca: string; cert: string; key: string }
const BunWebSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string>; tls: Tls }) => WebSocket

/**
 * Opens node `nodeId`'s agent websocket to the agent listener at `url` (wss): the node's certificate for
 * the listener's client check, its secret for the control plane's, and only the internal CA trusted.
 */
export const connectAgent = (url: string, nodeId: string, secret: string, tls: Tls) =>
  new BunWebSocket(`${url.replace(/^http/, 'ws').replace(/\/$/, '')}/v1/agent/connect`, { headers: { authorization: `Bearer ${nodeId}.${secret}` }, tls })
