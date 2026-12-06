import { Elysia } from 'elysia'
import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { routes } from './routes'
import { deleteProjectZones } from './services/project-cleanup.service'
import './resources/record.resource'
import './resources/zone.resource'

registerProjectHooks({ name: 'dns-zones', onProjectDelete: deleteProjectZones })

/** DNS zones and their record sets, under /v1/projects/:project/dns-zones. */
export const dnsZonesFeature = new Elysia({ name: 'feature-dns-zones' }).use(routes)

export { dnsZoneJobs } from './services/jobs/zone-jobs.service'
export { createRecord } from './services/zones/record.service'
export { listZones, ownsZone } from './services/zones/zone.service'
export { powerdns, type PowerDns } from './services/powerdns.service'
