// Bun's WebSocket takes request headers, which the DOM type this repo also loads doesn't know about.
const BunWebSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string>; tls?: { rejectUnauthorized: boolean } }) => WebSocket

/** Opens the agent websocket of node `nodeId` to the control plane at `url` (http(s) or ws(s)). */
export function connectAgent(url: string, nodeId: string, secret: string) {
  // The control plane's own agent dials localhost, which the public certificate doesn't name; on the same
  // machine there is nobody in between to check it against.
  const local = ['localhost', '127.0.0.1'].includes(new URL(url).hostname)
  return new BunWebSocket(`${url.replace(/^http/, 'ws').replace(/\/$/, '')}/v1/agent/connect`, {
    headers: { authorization: `Bearer ${nodeId}.${secret}` },
    ...(local ? { tls: { rejectUnauthorized: false } } : {}),
  })
}
