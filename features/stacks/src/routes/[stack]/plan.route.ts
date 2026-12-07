import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { StackBody, StackParams } from '../../consts/schemas.const'
import { planStack } from '../../services/stacks.service'
import { orTemplateError } from '../../utils/errors.util'

export const planRoute = new Elysia()
  .use(guard)
  .use(projectScope('stack'))
  .post(
    '/plan',
    ({ projectId, params, body }) =>
      orTemplateError(async () => ({ changes: (await planStack(projectId, params.stack, body.template, body.parameters ?? {})).changes })),
    {
      params: StackParams,
      body: StackBody,
      detail: { summary: 'The change set applying a template would make, without making it' },
    },
  )
