import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteRecord, getRecord, updateRecord } from '../../../../services/zones/record.service'

const Params = t.Object({ project: t.String(), zone: t.String(), record: t.String() })

export const recordRoute = new Elysia()
  .use(guard)
  .use(projectScope('dns'))
  .get('/:record', ({ projectId, params }) => getRecord(projectId, params.zone, params.record), { params: Params, detail: { summary: 'Get a record set' } })
  .put(
    '/:record',
    async ({ projectId, params, body, principal, status }) => status(202, await updateRecord(projectId, params.zone, params.record, body, principal!.id)),
    {
      params: Params,
      body: t.Object({ ttl: t.Optional(t.Integer({ minimum: 30, maximum: 604800 })), values: t.Array(t.String(), { minItems: 1 }) }),
      detail: { summary: "Replace a record set's TTL and values" },
    },
  )
  .delete(
    '/:record',
    async ({ projectId, params, principal, status }) => status(202, await deleteRecord(projectId, params.zone, params.record, principal!.id)),
    {
      params: Params,
      detail: { summary: 'Delete a record set' },
    },
  )
