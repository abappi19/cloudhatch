import { inProject } from '../queries/resource.query'
import type { CreateScheduleValues } from '../schemas/create-schedule.schema'
import { ok } from './api.service'

/** The API's target for the form's choice. An instance command is split on spaces, as a shell would for a plain command. */
function targetOf(v: CreateScheduleValues) {
  if (v.target === 'https') return { type: 'https' as const, url: v.url, method: v.method, ...(v.body && { body: v.body }) }
  if (v.target === 'instance') return { type: 'instance' as const, instanceId: v.instanceId, command: v.command.trim().split(/\s+/) }
  return { type: 'queue' as const, serviceId: v.serviceId, queue: v.queue, body: v.body }
}

export const createSchedule = (project: string, v: CreateScheduleValues) =>
  ok(inProject(project).schedules.post({ name: v.name, expression: v.expression, timeZone: v.timeZone, target: targetOf(v) }))

export const setScheduleEnabled = (project: string, id: string, enabled: boolean) => ok(inProject(project).schedules({ schedule: id }).patch({ enabled }))
