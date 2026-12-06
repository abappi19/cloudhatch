import { OVERLAY_PORT } from '@cloudhatch/protocol/overlay'

const octets = (ip: string) => ip.split('.').map(Number)
/** RFC 1918, shared address space (CGNAT, and the overlay itself), loopback and link-local: not dialable from outside. */
const hidden = (ip: string) => {
  const [a, b] = octets(ip) as [number, number]
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254)
}

/** A node's WireGuard endpoint from its addresses: a public one if it has one, else its first LAN address. */
export function pickEndpoint(addresses: string[]) {
  const ip = addresses.find((a) => !hidden(a)) ?? addresses.find((a) => !a.startsWith('127.') && !a.startsWith('169.254.') && !a.startsWith('100.96.'))
  return { endpoint: ip ? `${ip}:${OVERLAY_PORT}` : null, public: ip !== undefined && !hidden(ip) }
}
