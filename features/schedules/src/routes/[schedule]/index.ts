import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { ScheduleSettings } from '../../consts/schemas.const'
import { deleteSchedule, findSchedule, updateSchedule } from '../../services/schedules.service'
import { runsRoute } from './runs.route'

export const scheduleRoutes = new Elysia({ prefix: '/:schedule' })
  .use(guard)
  .use(projectScope('schedule'))
  .get('/', async ({ projectId, params, status }) => (await findSchedule(projectId, params.schedule)) ?? status(404, { message: 'Schedule not found.' }), {
    detail: { summary: 'Get a schedule and when it runs next' },
  })
  .patch(
    '/',
    async ({ projectId, params, body, principal, status }) => {
      const schedule = await findSchedule(projectId, params.schedule)
      if (!schedule) return status(404, { message: 'Schedule not found.' })
      try {
        return await updateSchedule(schedule, body, principal!.id)
      } catch (error) {
        return status(400, { message: (error as Error).message })
      }
    },
    { body: t.Partial(t.Object(ScheduleSettings)), detail: { summary: 'Change a schedule, or turn it off or on' } },
  )
  .delete(
    '/',
    async ({ projectId, params, principal, status }) =>
      (await deleteSchedule(projectId, params.schedule, principal!.id)) ? status(204) : status(404, { message: 'Schedule not found.' }),
    { detail: { summary: 'Delete a schedule and its run history' } },
  )
  .use(runsRoute)
