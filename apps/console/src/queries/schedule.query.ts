import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** A schedule's newest 100 runs, newest first. */
export const listRuns = (project: string, id: string) => ok(inProject(project).schedules({ schedule: id }).runs.get())

/** The next 5 times a cron expression would run in a time zone; a 400 with the reason when it's wrong. */
export const previewSchedule = (project: string, cron: string, timeZone: string) => ok(inProject(project).schedules.preview.post({ cron, timeZone }))
