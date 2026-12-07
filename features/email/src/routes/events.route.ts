import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { eventTypes } from '../db/email.schema'
import { listEvents } from '../services/messages.service'

// /v1/projects/:project/email/events
export const eventsRoute = new Elysia().use(guard).get('/events', ({ params, query }) => listEvents(params.project, query), {
  params: t.Object({ project: t.String() }),
  // A union of literals, not UnionEnum, which would default a missing type to the first one.
  query: t.Object({ type: t.Optional(t.Union(eventTypes.map((e) => t.Literal(e)))), recipient: t.Optional(t.String()) }),
  detail: { tags: ['Email'], summary: 'The delivery, bounce, complaint and failure log, newest first' },
})
