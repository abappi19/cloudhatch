import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { findSchedule, listRuns } from '../../services/schedules.service'

export const runsRoute = new Elysia()
  .use(guard)
  .use(projectScope('schedule'))
  .get(
    '/runs',
    async ({ projectId, params, status }) =>
      (await findSchedule(projectId, params.schedule)) ? listRuns(params.schedule) : status(404, { message: 'Schedule not found.' }),
    {
      params: t.Object({ project: t.String(), schedule: t.String() }),
      detail: { summary: "A schedule's newest 100 runs, newest first" },
    },
  )
