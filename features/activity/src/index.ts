import { Elysia } from 'elysia'
import { accessLogMiddleware } from './middlewares/access-log.middleware'
import { accessLogRoute } from './routes/access-log'
import { activityRoute } from './routes/activity.route'

export { recordActivity, whoOf, type NewActivity, type Who } from '@cloudhatch/activity-log'

/**
 * The activity log (who did what to which resource, from where, and how it ended: the console's timeline and
 * the audit trail), and the API access log for cluster admins.
 */
export const activityFeature = new Elysia({ name: 'feature-activity' })
  .use(accessLogMiddleware)
  .use(new Elysia({ prefix: '/v1/projects/:project/activity' }).use(activityRoute))
  .use(accessLogRoute)
