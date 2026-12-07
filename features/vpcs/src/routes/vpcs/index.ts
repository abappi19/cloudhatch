import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Name } from '../../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { createVpc, listVpcs } from '../../services/vpcs/vpc.service'
import { vpcRoutes } from './[vpc]'

export const vpcsRoutes = new Elysia({ prefix: '/vpcs', tags: ['VPCs'] })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId }) => listVpcs(projectId), { detail: { summary: 'List VPCs' } })
  .post('/', async ({ projectId, body, principal, status }) => status(201, await createVpc(projectId, body, principal!.id)), {
    body: t.Object({ name: Name, cidrBlock: t.String({ description: 'A private block from /16 to /28, such as 10.0.0.0/16' }) }),
    detail: { summary: 'Create a VPC' },
  })
  .use(vpcRoutes)
