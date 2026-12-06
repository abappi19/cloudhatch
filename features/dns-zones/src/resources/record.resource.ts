import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { DEFAULT_TTL, recordTypes } from '../consts/dns.const'
import { createRecord, deleteRecord, getRecord, updateRecord } from '../services/zones/record.service'
import { found, plain } from './resource.util'

const input = z.object({
  zoneId: z.string(),
  name: z.string().describe('@ for the zone itself, or a name in it such as www or _sip._tcp'),
  type: z.enum(recordTypes),
  ttl: z.number().int().min(30).max(604800).default(DEFAULT_TTL).describe('Seconds'),
  values: z.array(z.string()).min(1).describe('MX: "10 mail.example.com", SRV: "10 5 5060 sip.example.com", CAA: "0 issue letsencrypt.org", TXT: the text'),
})

// A record is found through its zone, so its id here is `<zone id>/<record id>`.
const split = (id: string) => id.split('/') as [string, string]

registerResource({
  type: 'cloudhatch::dns::record',
  description: 'A record set in a DNS zone',
  input,
  outputs: { id: 'The zone id and record id, as zone/record' },
  replaceOn: ['zoneId', 'name', 'type'],
  create: async (ctx, { zoneId, ...record }) => {
    const saved = await plain(createRecord(ctx.projectId, zoneId, record, ctx.actor))
    return { id: `${zoneId}/${saved.id}`, attributes: {} }
  },
  read: async (ctx, id) => {
    const [zoneId, recordId] = split(id)
    const r = await found(getRecord(ctx.projectId, zoneId, recordId))
    return r && { input: { zoneId, name: r.name, type: r.type as (typeof recordTypes)[number], ttl: r.ttl, values: r.values }, attributes: {}, ready: true }
  },
  update: async (ctx, id, { ttl, values }) => {
    const [zoneId, recordId] = split(id)
    await plain(updateRecord(ctx.projectId, zoneId, recordId, { ttl, values }, ctx.actor))
  },
  delete: (ctx, id) => plain(deleteRecord(ctx.projectId, ...split(id), ctx.actor)),
})
