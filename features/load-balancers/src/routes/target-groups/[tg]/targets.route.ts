import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { Target } from '../../../consts/schemas.const'
import { setTargets } from '../../../services/target-groups/target-group.service'

const Params = t.Object({ project: t.String(), tg: t.String() })

export const targetsRoute = new Elysia()
  .use(guard)
  .use(projectScope('load-balancer'))
  .put('/targets', async ({ projectId, params, body, principal }) => setTargets(projectId, params.tg, body.targets, principal!.id), {
    params: Params,
    body: t.Object({ targets: t.Array(Target) }),
    detail: { summary: "Replace a target group's targets" },
  })
