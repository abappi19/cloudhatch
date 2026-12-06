import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteZone, getZone } from '../../../services/zones/zone.service'
import { recordsRoutes } from './records'

export const zoneRoutes = new Elysia({ prefix: '/:zone' })
  .use(guard)
  .use(projectScope('dns'))
  .get('/', ({ projectId, params }) => getZone(projectId, params.zone), { detail: { summary: 'Get a DNS zone' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(202, await deleteZone(projectId, params.zone, principal!.id)), {
    detail: { summary: 'Delete a DNS zone and its records' },
  })
  .use(recordsRoutes)
