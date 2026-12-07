import { z } from 'zod'
import { NAME } from '../consts/patterns.const'

export const TARGETS = ['https', 'instance', 'queue'] as const

// One form for the three targets; only the chosen target's fields are checked.
export const createScheduleSchema = z
  .object({
    name: z.string().regex(NAME.pattern, NAME.message),
    expression: z.string().trim().min(1, 'Enter a cron expression, such as 0 3 * * *.'),
    timeZone: z.string().min(1),
    target: z.enum(TARGETS),
    url: z.string(),
    method: z.enum(['GET', 'POST']),
    body: z.string(),
    instanceId: z.string(),
    command: z.string(),
    serviceId: z.string(),
    queue: z.string(),
  })
  .superRefine((v, ctx) => {
    const need = (ok: boolean, path: string, message: string) => ok || ctx.addIssue({ code: 'custom', path: [path], message })
    if (v.target === 'https') need(/^https:\/\/\S+$/.test(v.url), 'url', 'Use an https:// address.')
    if (v.target === 'instance') {
      need(!!v.instanceId, 'instanceId', 'Pick an instance.')
      need(!!v.command.trim(), 'command', 'Enter the command to run.')
    }
    if (v.target === 'queue') {
      need(!!v.serviceId, 'serviceId', 'Pick a queue server.')
      need(!!v.queue.trim(), 'queue', 'Enter the queue name.')
    }
  })

export type CreateScheduleValues = z.infer<typeof createScheduleSchema>
