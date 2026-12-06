import { t } from 'elysia'

/** What a schedule fires: an HTTPS URL, a command in an instance, or a message to a managed queue. */
export const TargetSchema = t.Union([
  t.Object({
    type: t.Literal('https'),
    url: t.String({ pattern: '^https://', maxLength: 2048, description: 'Called from the control plane; private and reserved addresses are refused' }),
    method: t.Optional(t.UnionEnum(['GET', 'POST'], { default: 'POST' })),
    body: t.Optional(t.String({ maxLength: 262_144, description: 'Sent as JSON' })),
  }),
  t.Object({
    type: t.Literal('instance'),
    instanceId: t.String({ description: 'A running instance in this project' }),
    command: t.Array(t.String(), { minItems: 1, maxItems: 100, description: 'The program and its arguments, run without a shell' }),
  }),
  t.Object({
    type: t.Literal('queue'),
    serviceId: t.String({ description: 'A managed NATS service in this project' }),
    queue: t.String({ description: 'A queue of that service' }),
    body: t.String({ maxLength: 262_144 }),
  }),
])

export const ScheduleSettings = {
  expression: t.String({ maxLength: 255, description: 'Five cron fields: minute hour day month weekday, such as 0 9 * * 1-5' }),
  timeZone: t.Optional(t.String({ maxLength: 64, description: 'The IANA time zone the expression is in; UTC by default' })),
  target: TargetSchema,
  enabled: t.Optional(t.Boolean({ default: true })),
}
