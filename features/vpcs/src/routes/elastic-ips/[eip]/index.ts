import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../middlewares/project.middleware'
import { getElasticIp, releaseElasticIp } from '../../../services/elastic-ips/elastic-ip.service'
import { associationRoute } from './association.route'

export const elasticIpRoutes = new Elysia({ prefix: '/:eip' })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project, params }) => getElasticIp(project.id, params.eip), { detail: { summary: 'Get an elastic IP' } })
  .delete('/', async ({ project, params, principal, status }) => status(204, await releaseElasticIp(project.id, params.eip, principal!.id)), {
    detail: { summary: 'Release an elastic IP' },
  })
  .use(associationRoute)
