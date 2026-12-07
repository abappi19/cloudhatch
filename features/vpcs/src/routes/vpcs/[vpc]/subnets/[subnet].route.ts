import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteSubnet, getSubnet } from '../../../../services/vpcs/subnet.service'

export const subnetRoute = new Elysia()
  .use(guard)
  .use(projectScope('network'))
  .get('/:subnet', ({ projectId, params }) => getSubnet(projectId, params.subnet), { detail: { summary: 'Get a subnet' } })
  .delete('/:subnet', async ({ projectId, params, principal, status }) => status(202, await deleteSubnet(projectId, params.subnet, principal!.id)), {
    detail: { summary: 'Delete a subnet' },
  })
