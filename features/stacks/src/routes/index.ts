import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { listStacks } from '../services/stacks.service'
import { stackRoutes } from './[stack]'

export const stacksRoutes = new Elysia({ prefix: '/v1/projects/:project/stacks', tags: ['Stacks'] })
  .use(guard)
  .use(projectScope('stack'))
  .get('/', ({ projectId }) => listStacks(projectId), { detail: { summary: 'List the stacks' } })
  .use(stackRoutes)
