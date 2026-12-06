import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../../middlewares/project.middleware'
import { deleteSubnet, getSubnet } from '../../../../services/vpcs/subnet.service'

export const subnetRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .get('/:subnet', ({ project, params }) => getSubnet(project.id, params.subnet), { detail: { summary: 'Get a subnet' } })
  .delete('/:subnet', async ({ project, params, principal, status }) => status(202, await deleteSubnet(project.id, params.subnet, principal!.id)), {
    detail: { summary: 'Delete a subnet' },
  })
