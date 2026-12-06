import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { recordTypes } from '../../../../consts/dns.const'
import { createRecord, listRecords } from '../../../../services/zones/record.service'
import { recordRoute } from './[record].route'

const Params = t.Object({ project: t.String(), zone: t.String() })

export const recordsRoutes = new Elysia({ prefix: '/records' })
  .use(guard)
  .use(projectScope('dns'))
  .get('/', ({ projectId, params }) => listRecords(projectId, params.zone), { params: Params, detail: { summary: "List a zone's record sets" } })
  .post('/', async ({ projectId, params, body, principal, status }) => status(202, await createRecord(projectId, params.zone, body, principal!.id)), {
    params: Params,
    body: t.Object({
      name: t.String({ description: '@ for the zone itself, or a name in it such as www or _sip._tcp' }),
      type: t.UnionEnum(recordTypes),
      ttl: t.Optional(t.Integer({ minimum: 30, maximum: 604800, description: 'Seconds, 300 by default' })),
      values: t.Array(t.String(), {
        minItems: 1,
        description: 'MX: "10 mail.example.com", SRV: "10 5 5060 sip.example.com", CAA: "0 issue letsencrypt.org", TXT: the text',
      }),
    }),
    detail: { summary: 'Create a record set' },
  })
  .use(recordRoute)
