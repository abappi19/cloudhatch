import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { StackBody, StackParams } from '../../consts/schemas.const'
import { applyStack, deleteStack, findStack, stackResourceRows } from '../../services/stacks.service'
import { orTemplateError } from '../../utils/errors.util'
import { driftRoute } from './drift.route'
import { planRoute } from './plan.route'

export const stackRoutes = new Elysia({ prefix: '/:stack' })
  .use(guard)
  .use(projectScope('stack'))
  .get(
    '/',
    async ({ projectId, params, status }) => {
      const stack = await findStack(projectId, params.stack)
      return stack ? { ...stack, resources: await stackResourceRows(stack.id) } : status(404, { message: 'Stack not found.' })
    },
    { params: StackParams, detail: { summary: 'Get a stack: its status, outputs and resources' } },
  )
  .put(
    '/',
    ({ projectId, params, body, principal, status }) =>
      orTemplateError(async () => status(202, await applyStack(projectId, params.stack, body.template, body.parameters ?? {}, principal ?? null))),
    { params: StackParams, body: StackBody, detail: { summary: 'Apply a template: plan it, then make the changes as a job, rolling back on failure' } },
  )
  .delete(
    '/',
    async ({ projectId, params, principal, status }) => {
      const stack = await findStack(projectId, params.stack)
      if (!stack) return status(404, { message: 'Stack not found.' })
      await deleteStack(stack, principal ?? null)
      return status(202, { message: `Deleting stack ${stack.name}.` })
    },
    { params: StackParams, detail: { summary: "Delete a stack's resources, dependents first, then the stack" } },
  )
  .use(planRoute)
  .use(driftRoute)
