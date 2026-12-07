import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listRecords } from '../queries/dns.query'
import type { DnsRecordValues } from '../schemas/dns-record.schema'
import { createRecord, deleteRecord } from '../services/dns.service'
import { useProject } from './use-resources'

export function useRecords(zone: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.records(project, zone), queryFn: () => listRecords(project, zone) })
}

function useRecordChange<A>(zone: string, fn: (project: string, args: A) => Promise<unknown>) {
  const project = useProject()
  const client = useQueryClient()
  return useMutation({ mutationFn: (args: A) => fn(project, args), onSuccess: () => client.invalidateQueries({ queryKey: QUERY_KEYS.records(project, zone) }) })
}

export const useCreateRecord = (zone: string) => useRecordChange(zone, (p, v: DnsRecordValues) => createRecord(p, zone, v))
export const useDeleteRecord = (zone: string) => useRecordChange(zone, (p, record: string) => deleteRecord(p, zone, record))
