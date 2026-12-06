import { Elysia } from 'elysia'
import { activityRoute } from './routes/activity.route'

export { recordActivity, type NewActivity } from './services/record.service'

/** The activity log: who did what to which resource and how it ended. The console's timeline and the audit trail. */
export const activityFeature = new Elysia({ name: 'feature-activity', prefix: '/v1/projects/:project/activity' }).use(activityRoute)
