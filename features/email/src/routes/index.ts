import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { domainsRoute } from './domains'
import { eventsRoute } from './events.route'
import { limitsRoute } from './limits.route'
import { messagesRoute } from './messages'

// /v1/projects/:project/email
export const emailRoute = new Elysia({ prefix: '/v1/projects/:project/email' })
  .use(guard)
  .use(projectScope('email'))
  .use(domainsRoute)
  .use(messagesRoute)
  .use(eventsRoute)
  .use(limitsRoute)
