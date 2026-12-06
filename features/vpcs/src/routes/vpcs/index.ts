import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Name } from '../../consts/schemas.const'
import { projectScope } from '../../middlewares/project.middleware'
import { createVpc, listVpcs } from '../../services/vpcs/vpc.service'
import { vpcRoutes } from './[vpc]'

export const vpcsRoutes = new Elysia({ prefix: '/vpcs', tags: ['VPCs'] })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project }) => listVpcs(project.id), { detail: { summary: 'List VPCs' } })
  .post('/', async ({ project, body, principal, status }) => status(201, await createVpc(project.id, body, principal!.id)), {
    body: t.Object({ name: Name, cidr: t.String({ description: 'A private block from /16 to /28, such as 10.0.0.0/16' }) }),
    detail: { summary: 'Create a VPC' },
  })
  .use(vpcRoutes)
