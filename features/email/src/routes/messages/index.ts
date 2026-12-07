import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { MAX_RECIPIENTS } from '../../consts/email.const'
import { getMessage, listMessages, sendMessage } from '../../services/messages.service'

const detail = (summary: string) => ({ tags: ['Email'], summary })
const params = t.Object({ project: t.String() })
const Address = t.String({ pattern: '^[^\\s@<>",]+@[^\\s@<>",]+\\.[^\\s@<>",]+$', maxLength: 254 })
const BODY_MAX = 262_144

// /v1/projects/:project/email/messages
export const messagesRoute = new Elysia({ prefix: '/messages' })
  .use(guard)
  .get('/', ({ params, query }) => listMessages(params.project, query.before), {
    params,
    query: t.Object({ before: t.Optional(t.Date({ description: 'The oldest createdAt of the page before' })) }),
    detail: detail('List sent messages, newest first, 100 at a time'),
  })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      if (!body.text && !body.html) return status(400, 'Give the message a text or html body, or both')
      const sent = await sendMessage(params.project, body, principal!)
      return 'error' in sent ? status(sent.error, sent.message) : status(202, sent)
    },
    {
      params,
      body: t.Object({
        from: t.String({ ...Address, description: 'An address at a verified sending domain' }),
        fromName: t.Optional(t.String({ maxLength: 128 })),
        to: t.Array(Address, { minItems: 1, maxItems: MAX_RECIPIENTS }),
        replyTo: t.Optional(Address),
        subject: t.String({ minLength: 1, maxLength: 998 }),
        text: t.Optional(t.String({ maxLength: BODY_MAX })),
        html: t.Optional(t.String({ maxLength: BODY_MAX })),
      }),
      detail: detail('Send a message: queued, signed with DKIM and delivered by a job'),
    },
  )
  .get('/:message', async ({ params, status }) => (await getMessage(params.project, params.message)) ?? status(404, 'Message not found'), {
    params: t.Object({ project: t.String(), message: t.String() }),
    detail: detail('Get a message and its delivery status'),
  })
