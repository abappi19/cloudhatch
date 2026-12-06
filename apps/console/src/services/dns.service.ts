import { inProject } from '../queries/resource.query'
import type { CreateDnsZoneValues } from '../schemas/create-dns-zone.schema'
import type { DnsRecordValues } from '../schemas/dns-record.schema'
import { ok } from './api.service'

export const createDnsZone = (project: string, v: CreateDnsZoneValues) => ok(inProject(project)['dns-zones'].post(v))

const zone = (project: string, id: string) => inProject(project)['dns-zones']({ zone: id })

export const createRecord = (project: string, zoneId: string, { values, ...v }: DnsRecordValues) =>
  ok(
    zone(project, zoneId).records.post({
      ...v,
      values: values
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    }),
  )

export const deleteRecord = (project: string, zoneId: string, record: string) => ok(zone(project, zoneId).records({ record }).delete())
