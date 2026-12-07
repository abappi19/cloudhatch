import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { getElasticIp, releaseElasticIp } from '../../../services/elastic-ips/elastic-ip.service'
import { associationRoute } from './association.route'

export const elasticIpRoutes = new Elysia({ prefix: '/:eip' })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId, params }) => getElasticIp(projectId, params.eip), { detail: { summary: 'Get an elastic IP' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(204, await releaseElasticIp(projectId, params.eip, principal!.id)), {
    detail: { summary: 'Release an elastic IP' },
  })
  .use(associationRoute)
