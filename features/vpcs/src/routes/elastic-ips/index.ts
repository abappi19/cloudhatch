import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../middlewares/project.middleware'
import { allocateElasticIp, listElasticIps } from '../../services/elastic-ips/elastic-ip.service'
import { elasticIpRoutes } from './[eip]'

export const elasticIpsRoutes = new Elysia({ prefix: '/elastic-ips', tags: ['Elastic IPs'] })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project }) => listElasticIps(project.id), { detail: { summary: 'List elastic IPs' } })
  .post('/', async ({ project, body, principal, status }) => status(201, await allocateElasticIp(project.id, body.address, principal!.id)), {
    body: t.Object({ address: t.String({ description: 'An IPv4 address the node answers on, its own or one routed to it' }) }),
    detail: { summary: 'Allocate an elastic IP' },
  })
  .use(elasticIpRoutes)
