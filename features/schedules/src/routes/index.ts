import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { ScheduleSettings } from '../consts/schemas.const'
import { createSchedule, listSchedules } from '../services/schedules.service'
import { scheduleRoutes } from './[schedule]'
import { previewRoute } from './preview.route'

export const schedulesRoutes = new Elysia({ prefix: '/v1/projects/:project/schedules', tags: ['Schedules'] })
  .use(guard)
  .use(projectScope('schedule'))
  .get('/', ({ projectId }) => listSchedules(projectId), { detail: { summary: 'List the schedules' } })
  .post(
    '/',
    async ({ projectId, body, principal, status }) => {
      try {
        const saved = await createSchedule(projectId, body, principal!.id)
        return saved === 'taken' ? status(409, { message: `A schedule named ${body.name} already exists.` }) : status(201, saved)
      } catch (error) {
        return status(400, { message: (error as Error).message })
      }
    },
    {
      body: t.Object({ name: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes' }), ...ScheduleSettings }),
      detail: { summary: 'Create a schedule' },
    },
  )
  .use(previewRoute)
  .use(scheduleRoutes)
