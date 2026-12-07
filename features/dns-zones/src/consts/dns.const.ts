export const recordTypes = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'NS'] as const
export type RecordType = (typeof recordTypes)[number]

/** Seconds a resolver may cache a record when the request doesn't say. */
export const DEFAULT_TTL = 300
