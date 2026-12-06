import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { StackParams } from '../../consts/schemas.const'
import { drift, findStack } from '../../services/stacks.service'

export const driftRoute = new Elysia()
  .use(guard)
  .use(projectScope('stack'))
  .get(
    '/drift',
    async ({ projectId, params, principal, status }) => {
      const stack = await findStack(projectId, params.stack)
      return stack ? drift(stack, principal ?? null) : status(404, { message: 'Stack not found.' })
    },
    { params: StackParams, detail: { summary: "Compare each of the stack's resources with what the stack made" } },
  )
