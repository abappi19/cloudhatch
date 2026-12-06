import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../middlewares/project.middleware'
import { associateElasticIp, disassociateElasticIp } from '../../../services/elastic-ips/elastic-ip.service'

const Params = t.Object({ project: t.String(), eip: t.String() })

export const associationRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .put(
    '/association',
    async ({ project, params, body, principal, status }) => status(202, await associateElasticIp(project.id, params.eip, body, principal!.id)),
    {
      body: t.Object({ subnetId: t.String(), privateAddress: t.String(), instanceId: t.Optional(t.String()) }),
      params: Params,
      detail: { summary: 'Point an elastic IP at an address in a subnet' },
    },
  )
  .delete('/association', async ({ project, params, principal, status }) => status(202, await disassociateElasticIp(project.id, params.eip, principal!.id)), {
    params: Params,
    detail: { summary: 'Disassociate an elastic IP' },
  })
