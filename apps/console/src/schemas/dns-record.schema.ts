import { z } from 'zod'

export const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'NS'] as const

export const dnsRecordSchema = z.object({
  name: z.string().trim().min(1, 'Use @ for the zone itself, or a name such as www.'),
  type: z.enum(RECORD_TYPES),
  ttl: z.number({ error: 'Enter seconds.' }).int().min(30).max(604800),
  // One value per line.
  values: z.string().refine((v) => v.trim().length > 0, 'Enter at least one value.'),
})

export type DnsRecordValues = z.infer<typeof dnsRecordSchema>
