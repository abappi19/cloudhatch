import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { createZone, listZones } from '../../services/zones/zone.service'
import { zoneRoutes } from './[zone]'

export const zonesRoutes = new Elysia({ prefix: '/dns-zones', tags: ['DNS'] })
  .use(guard)
  .use(projectScope('dns'))
  .get('/', ({ projectId }) => listZones(projectId), { detail: { summary: 'List DNS zones' } })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createZone(projectId, body.name, principal!.id)), {
    body: t.Object({ name: t.String({ description: 'The domain, such as example.com' }) }),
    detail: { summary: 'Create a DNS zone' },
  })
  .use(zoneRoutes)
