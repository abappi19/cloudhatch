import { isIPv4, isIPv6 } from 'node:net'
import type { RecordType } from '../consts/dns.const'

const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/

/** Whether `name` is a host name of labels such as `mail.example.com` (a trailing dot is fine). */
const isHostName = (name: string) => {
  const labels = name.replace(/\.$/, '').split('.')
  return name.length <= 254 && labels.every((l) => LABEL.test(l))
}

/** Why a zone name is wrong (lowercase, at least two labels), or undefined. */
export const checkZoneName = (zone: string) =>
  isHostName(zone) && !zone.endsWith('.') && zone.includes('.') ? undefined : `${zone} is not a domain such as example.com.`

/** The record's full name with a trailing dot, as PowerDNS keeps it: `@` is the zone itself, `www` is `www.<zone>.` */
export function fqdn(name: string, zone: string) {
  if (name === '@') return `${zone}.`
  const labels = name.split('.')
  if (labels.some((l, i) => !(LABEL.test(l) || (l === '*' && i === 0)))) return undefined
  const full = `${name}.${zone}.`
  return full.length <= 254 ? full : undefined
}

const host = (value: string) => (isHostName(value) ? `${value.replace(/\.$/, '')}.` : undefined)
const uint = (text: string | undefined, max: number) => (text !== undefined && /^\d{1,5}$/.test(text) && Number(text) <= max ? text : undefined)

/** TXT text as DNS strings: quoted, `"` and `\` escaped, split into 255-character pieces. */
const quote = (text: string) => (text.match(/[\s\S]{1,255}/g) ?? ['']).map((piece) => `"${piece.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`).join(' ')

/** One value as PowerDNS's record content, or undefined when it isn't valid for the type. */
function content(type: RecordType, value: string) {
  const parts = value.trim().split(/\s+/)
  switch (type) {
    case 'A':
      return isIPv4(value) ? value : undefined
    case 'AAAA':
      return isIPv6(value) ? value : undefined
    case 'CNAME':
    case 'NS':
      return host(value)
    case 'MX': {
      const [priority, target] = parts
      const h = target && host(target)
      return parts.length === 2 && uint(priority, 65535) && h ? `${priority} ${h}` : undefined
    }
    case 'SRV': {
      const [priority, weight, port, target] = parts
      const h = target && host(target)
      return parts.length === 4 && uint(priority, 65535) && uint(weight, 65535) && uint(port, 65535) && h ? `${priority} ${weight} ${port} ${h}` : undefined
    }
    case 'CAA': {
      const m = value.match(/^(\d{1,3}) (issue|issuewild|iodef) "?([^"\s]*)"?$/)
      return m && Number(m[1]) <= 255 ? `${m[1]} ${m[2]} "${m[3]}"` : undefined
    }
    case 'TXT':
      return value.length <= 4000 ? quote(value) : undefined
  }
}

/**
 * Checks a record set and turns its values into PowerDNS's contents. A CNAME has one value and isn't at
 * the zone's apex. Returns the contents, or why not.
 */
export function checkRecord(type: RecordType, name: string, values: string[]): string[] | string {
  if (!values.length) return 'A record needs at least one value.'
  if (type === 'CNAME' && (values.length > 1 || name === '@')) return 'A CNAME has one value and can’t be at the zone’s apex (@).'
  const contents = values.map((v) => content(type, v))
  const bad = contents.findIndex((c) => c === undefined)
  return bad === -1 ? (contents as string[]) : `${values[bad]} is not a valid ${type} value.`
}
