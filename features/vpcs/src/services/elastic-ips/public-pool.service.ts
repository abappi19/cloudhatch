import { status } from 'elysia'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { elasticIps } from '../../db/elastic-ips.schema'
import { formatCidr, formatIp, parseCidr } from '../../utils/cidr.util'

/** Addresses other features hold in the public range (features/load-balancers registers its own in its index). */
export const publicAddressHolders: (() => Promise<string[]>)[] = []

/**
 * The first free address in CLOUDHATCH_OVN_PUBLIC_RANGE, the block the user routes to the cluster, or
 * undefined when none is set. Its first and last addresses are skipped, as the network's and broadcast.
 * ponytail: scans the range per call; keep a free list once ranges pass a few thousand addresses.
 */
export async function nextPublicAddress() {
  const range = env.CLOUDHATCH_OVN_PUBLIC_RANGE ? parseCidr(env.CLOUDHATCH_OVN_PUBLIC_RANGE) : undefined
  if (!range) return undefined
  const taken = new Set([
    ...(await db.select({ address: elasticIps.address }).from(elasticIps)).map((e) => e.address),
    ...(await Promise.all(publicAddressHolders.map((h) => h()))).flat(),
  ])
  const size = 2 ** (32 - range.prefix)
  const [first, last] = range.prefix >= 31 ? [range.base, range.base + size - 1] : [range.base + 1, range.base + size - 2]
  for (let ip = first; ip <= last; ip++) if (!taken.has(formatIp(ip))) return formatIp(ip)
  throw status(409, `Every address in ${formatCidr(range)} is in use.`)
}
