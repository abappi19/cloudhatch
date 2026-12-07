// The node overlay, over the same `call` frames as Incus calls, answered by the agent itself:
// `GET /cloudhatch/overlay` returns the node's WireGuard public key and the addresses it has (making the key
// on first use; the private key never leaves the node), and `PUT /cloudhatch/overlay` with an OverlayConfig
// brings `wg0` in line with it. An older agent answers 403, as for any path outside /1.0.

export const OVERLAY_PATH = '/cloudhatch/overlay'

/** The UDP port every node's WireGuard listens on. */
export const OVERLAY_PORT = 51820

/** What GET answers: the public key, and the node's own IPv4 addresses, to pick its endpoint from. */
export type OverlayInfo = { publicKey: string; addresses: string[] }

export type OverlayPeer = { publicKey: string; endpoint?: string; allowedIps: string[]; keepalive?: number }
/** What PUT takes: this node's overlay address (`100.96.0.1/16`) and its peers. */
export type OverlayConfig = { address: string; peers: OverlayPeer[] }

const IP = '(?:\\d{1,3}\\.){3}\\d{1,3}'
const KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw480]=$/
const CIDR = new RegExp(`^${IP}/\\d{1,2}$`)
const ENDPOINT = new RegExp(`^${IP}:\\d{1,5}$`)

/** Whether a PUT body is an OverlayConfig with nothing that could break out of a line of wg0.conf. */
export function isOverlayConfig(body: unknown): body is OverlayConfig {
  const { address, peers } = (body ?? {}) as Partial<OverlayConfig>
  return (
    typeof address === 'string' &&
    CIDR.test(address) &&
    Array.isArray(peers) &&
    peers.every(
      (p) =>
        typeof p?.publicKey === 'string' &&
        KEY.test(p.publicKey) &&
        (p.endpoint === undefined || ENDPOINT.test(p.endpoint)) &&
        Array.isArray(p.allowedIps) &&
        p.allowedIps.every((a) => typeof a === 'string' && CIDR.test(a)) &&
        (p.keepalive === undefined || Number.isInteger(p.keepalive)),
    )
  )
}
