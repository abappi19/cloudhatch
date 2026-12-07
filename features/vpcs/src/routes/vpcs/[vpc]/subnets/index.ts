import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Name } from '../../../../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { createSubnet, listSubnets } from '../../../../services/vpcs/subnet.service'
import { subnetRoute } from './[subnet].route'

const Params = t.Object({ project: t.String(), vpc: t.String() })

export const subnetsRoutes = new Elysia({ prefix: '/subnets' })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId, params }) => listSubnets(projectId, params.vpc), { params: Params, detail: { summary: "List a VPC's subnets" } })
  .post('/', async ({ projectId, params, body, principal, status }) => status(202, await createSubnet(projectId, params.vpc, body, principal!.id)), {
    body: t.Object({
      name: Name,
      cidrBlock: t.String({ description: "A block inside the VPC's, from /16 to /28" }),
      nat: t.Optional(t.Boolean({ description: 'Outbound internet through the node (default true)' })),
    }),
    params: Params,
    detail: { summary: 'Create a subnet' },
  })
  .use(subnetRoute)
