import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { checkTimeZone, nextRun, parseCron } from '../utils/cron.util'

/** The next runs of a cron expression in a time zone, for the console's wizard to show before saving. */
export const previewRoute = new Elysia()
  .use(guard)
  .use(projectScope('schedule'))
  .post(
    '/preview',
    ({ body, status }) => {
      try {
        const timeZone = body.timeZone ?? 'UTC'
        checkTimeZone(timeZone)
        const cron = parseCron(body.cron)
        const runs: Date[] = []
        for (let after = new Date(); runs.length < 5;) {
          const next = nextRun(cron, timeZone, after)
          if (!next) break
          runs.push((after = next))
        }
        return { runs }
      } catch (error) {
        return status(400, { message: (error as Error).message })
      }
    },
    {
      body: t.Object({ cron: t.String({ maxLength: 255 }), timeZone: t.Optional(t.String({ maxLength: 64 })) }),
      detail: { summary: 'The next 5 times a cron expression would run, in a time zone' },
    },
  )
