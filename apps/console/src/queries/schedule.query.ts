import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** A schedule's newest 100 runs, newest first. */
export const listRuns = (project: string, id: string) => ok(inProject(project).schedules({ schedule: id }).runs.get())
