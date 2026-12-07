import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { associateElasticIp, disassociateElasticIp } from '../../../services/elastic-ips/elastic-ip.service'

const Params = t.Object({ project: t.String(), eip: t.String() })

export const associationRoute = new Elysia()
  .use(guard)
  .use(projectScope('network'))
  .put(
    '/association',
    async ({ projectId, params, body, principal, status }) => status(202, await associateElasticIp(projectId, params.eip, body, principal!.id)),
    {
      body: t.Object({ subnetId: t.String(), privateAddress: t.String(), instanceId: t.Optional(t.String()) }),
      params: Params,
      detail: { summary: 'Point an elastic IP at an address in a subnet' },
    },
  )
  .delete('/association', async ({ projectId, params, principal, status }) => status(202, await disassociateElasticIp(projectId, params.eip, principal!.id)), {
    params: Params,
    detail: { summary: 'Disassociate an elastic IP' },
  })
