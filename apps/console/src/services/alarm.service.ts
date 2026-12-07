import { inProject } from '../queries/resource.query'
import type { CreateAlarmValues } from '../schemas/create-alarm.schema'
import { ok } from './api.service'

export const createAlarm = (project: string, { webhookUrl, ...v }: CreateAlarmValues) =>
  ok(inProject(project).alarms.post({ ...v, ...(webhookUrl && { webhookUrl }) }))
