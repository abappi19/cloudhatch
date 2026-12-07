import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { allocateElasticIp, listElasticIps } from '../../services/elastic-ips/elastic-ip.service'
import { elasticIpRoutes } from './[eip]'

export const elasticIpsRoutes = new Elysia({ prefix: '/elastic-ips', tags: ['Elastic IPs'] })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId }) => listElasticIps(projectId), { detail: { summary: 'List elastic IPs' } })
  .post('/', async ({ projectId, body, principal, status }) => status(201, await allocateElasticIp(projectId, body.address, principal!.id)), {
    body: t.Object({
      address: t.Optional(t.String({ description: "An IPv4 address the node answers on; without one, the next free address in the cluster's public range" })),
    }),
    detail: { summary: 'Allocate an elastic IP' },
  })
  .use(elasticIpRoutes)
