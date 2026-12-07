import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteVpc, getVpc } from '../../../services/vpcs/vpc.service'
import { subnetsRoutes } from './subnets'

export const vpcRoutes = new Elysia({ prefix: '/:vpc' })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId, params }) => getVpc(projectId, params.vpc), { detail: { summary: 'Get a VPC' } })
  .delete('/', async ({ projectId, params, principal, status }) => status(204, await deleteVpc(projectId, params.vpc, principal!.id)), {
    detail: { summary: 'Delete a VPC with no subnets or security groups left' },
  })
  .use(subnetsRoutes)
