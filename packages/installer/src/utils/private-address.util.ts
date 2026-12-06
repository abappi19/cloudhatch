import { networkInterfaces } from 'node:os'

type Address = { address: string; family: string | number; internal: boolean }

// 10/8, 172.16/12, 192.168/16, and 100.64/10, where overlay networks such as WireGuard's usually live.
const PRIVATE = [/^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./]

/**
 * The address this node's Incus listens on for the other members: `CLOUDHATCH_NODE_ADDRESS` when set, else
 * the first private IPv4 address of the machine. Never a public one by default.
 */
export function privateAddress(override = process.env.CLOUDHATCH_NODE_ADDRESS, interfaces: Record<string, Address[] | undefined> = networkInterfaces()) {
  if (override) return override
  const found = Object.values(interfaces)
    .flat()
    .find((a) => a && !a.internal && (a.family === 'IPv4' || a.family === 4) && PRIVATE.some((p) => p.test(a.address)))
  if (!found) throw new Error('This machine has no private IPv4 address for the other nodes to reach it on. Set CLOUDHATCH_NODE_ADDRESS to the one to use.')
  return found.address
}
