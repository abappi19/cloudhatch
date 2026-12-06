import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '../../../middlewares/project.middleware'
import { deleteVpc, getVpc } from '../../../services/vpcs/vpc.service'
import { subnetsRoutes } from './subnets'

export const vpcRoutes = new Elysia({ prefix: '/:vpc' })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project, params }) => getVpc(project.id, params.vpc), { detail: { summary: 'Get a VPC' } })
  .delete('/', async ({ project, params, principal, status }) => status(204, await deleteVpc(project.id, params.vpc, principal!.id)), {
    detail: { summary: 'Delete a VPC with no subnets or security groups left' },
  })
  .use(subnetsRoutes)
