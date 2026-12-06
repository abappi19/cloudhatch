import { ok } from '../services/api.service'
import { inProject } from './resource.query'

/** A zone's record sets. */
export const listRecords = (project: string, zoneId: string) => ok(inProject(project)['dns-zones']({ zone: zoneId }).records.get())
