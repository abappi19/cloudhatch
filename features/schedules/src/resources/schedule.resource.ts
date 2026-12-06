import { z } from 'zod'
import { registerResource } from '@cloudhatch/resources'
import { createSchedule, deleteSchedule, findSchedule, updateSchedule } from '../services/schedules.service'

const target = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('https'),
    url: z
      .string()
      .regex(/^https:\/\//)
      .max(2048)
      .describe('Called from the control plane; private and reserved addresses are refused'),
    method: z.enum(['GET', 'POST']).optional(),
    body: z.string().max(262_144).optional().describe('Sent as JSON'),
  }),
  z.object({
    type: z.literal('instance'),
    instanceId: z.string().describe('A running instance in this project'),
    command: z.array(z.string()).min(1).max(100).describe('The program and its arguments, run without a shell'),
  }),
  z.object({
    type: z.literal('queue'),
    serviceId: z.string().describe('A managed NATS service in this project'),
    queue: z.string().describe('A queue of that service'),
    body: z.string().max(262_144),
  }),
])

const input = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/),
  expression: z.string().max(255).describe('Five cron fields: minute hour day month weekday, such as 0 9 * * 1-5'),
  timeZone: z.string().max(64).default('UTC').describe('The IANA time zone the expression is in'),
  target,
  enabled: z.boolean().default(true),
})

registerResource({
  type: 'cloudhatch::operations::schedule',
  description: 'A cron expression that calls a URL, runs a command in an instance or sends a queue message',
  input,
  outputs: { id: 'The schedule id', nextRunAt: 'When it runs next' },
  replaceOn: ['name'],
  create: async (ctx, value) => {
    const saved = await createSchedule(ctx.projectId, value, ctx.actor)
    if (saved === 'taken') throw new Error(`A schedule named ${value.name} already exists.`)
    return { id: saved.id, attributes: { nextRunAt: saved.nextRunAt } }
  },
  read: async (ctx, id) => {
    const s = await findSchedule(ctx.projectId, id)
    return (
      s && {
        input: { name: s.name, expression: s.expression, timeZone: s.timeZone, target: s.target, enabled: s.enabled },
        attributes: { nextRunAt: s.nextRunAt },
        ready: true,
      }
    )
  },
  update: async (ctx, id, { name: _, ...change }) => {
    const schedule = await findSchedule(ctx.projectId, id)
    if (!schedule) throw new Error('Schedule not found.')
    await updateSchedule(schedule, change, ctx.actor)
  },
  delete: async (ctx, id) => {
    await deleteSchedule(ctx.projectId, id, ctx.actor)
  },
})
