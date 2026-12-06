import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { whoOf } from '@cloudhatch/feature-activity'
import { metricNames } from '@cloudhatch/feature-metrics'
import { comparisons } from '../db/alarms.schema'
import { createAlarm, deleteAlarm, findAlarm, listAlarms } from '../services/alarms.service'

const detail = (summary: string) => ({ tags: ['Monitoring'], summary })

export const alarmsRoute = new Elysia({ prefix: '/v1/projects/:project/alarms' })
  .use(guard)
  .use(projectScope('alarm'))
  .get('/', ({ params }) => listAlarms(params.project), { detail: detail('List the alarms') })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      const alarm = await createAlarm(params.project, body, whoOf(principal))
      return alarm === 'taken' ? status(409, `An alarm named ${body.name} already exists`) : status(201, alarm)
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        resourceId: t.String({ description: 'The instance whose metric is watched' }),
        metric: t.UnionEnum(metricNames),
        comparison: t.UnionEnum(comparisons),
        threshold: t.Number(),
        periodSeconds: t.Optional(t.Integer({ minimum: 60, maximum: 86_400, default: 60 })),
        evaluationPeriods: t.Optional(t.Integer({ minimum: 1, maximum: 100, default: 1, description: 'Periods in a row that must breach' })),
        webhookUrl: t.Optional(t.String({ pattern: '^https?://', description: 'Called with a JSON POST when the state changes' })),
      }),
      detail: detail('Create an alarm'),
    },
  )
  .get('/:alarm', async ({ params, status }) => (await findAlarm(params.project, params.alarm)) ?? status(404, 'Alarm not found'), {
    detail: detail('Get an alarm and its state'),
  })
  .delete(
    '/:alarm',
    async ({ params, principal, status }) =>
      (await deleteAlarm(params.project, params.alarm, whoOf(principal))) ? status(204) : status(404, 'Alarm not found'),
    { detail: detail('Delete an alarm') },
  )
