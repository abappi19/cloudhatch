// IPv4 addresses and CIDR blocks as plain numbers, for checking VPC and subnet ranges. IPv6 comes later.

export type Cidr = { base: number; prefix: number }

/** The address as a number, or undefined when it isn't a dotted IPv4 address. */
export function parseIp(text: string) {
  const parts = text.split('.')
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return undefined
  return parts.reduce((n, p) => n * 256 + Number(p), 0)
}

export const formatIp = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')

const size = (c: Cidr) => 2 ** (32 - c.prefix)

/** `10.0.0.0/16` as a block, or undefined when it is malformed or its address isn't the block's first. */
export function parseCidr(text: string): Cidr | undefined {
  const [address, prefixText, ...rest] = text.split('/')
  const base = parseIp(address ?? '')
  const prefix = Number(prefixText)
  if (rest.length || base === undefined || !/^\d{1,2}$/.test(prefixText ?? '') || prefix > 32) return undefined
  return base % 2 ** (32 - prefix) === 0 ? { base, prefix } : undefined
}

export const formatCidr = (c: Cidr) => `${formatIp(c.base)}/${c.prefix}`

export const contains = (outer: Cidr, inner: Cidr) =>
  inner.prefix >= outer.prefix && inner.base >= outer.base && inner.base + size(inner) <= outer.base + size(outer)

export const overlaps = (a: Cidr, b: Cidr) => a.base < b.base + size(b) && b.base < a.base + size(a)

/** The first host, which the subnet's network takes as its gateway, as Incus writes it: `10.0.1.1/24`. */
export const gateway = (c: Cidr) => `${formatIp(c.base + 1)}/${c.prefix}`

const PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'].map((c) => parseCidr(c)!)

/** Checks a block for a VPC or subnet: well formed, private (RFC 1918), and /16 to /28 as on the big clouds. Returns the block or why not. */
export function checkCidr(text: string): Cidr | string {
  const cidrBlock = parseCidr(text)
  if (!cidrBlock) return `${text} is not a CIDR block such as 10.0.0.0/16, with the block's first address.`
  if (cidrBlock.prefix < 16 || cidrBlock.prefix > 28) return `${text} must be between /16 and /28.`
  if (!PRIVATE.some((p) => contains(p, cidrBlock))) return `${text} must be in a private range: 10.0.0.0/8, 172.16.0.0/12 or 192.168.0.0/16.`
  return cidrBlock
}
