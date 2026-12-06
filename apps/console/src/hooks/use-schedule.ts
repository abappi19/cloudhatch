import { useMutation, useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listRuns } from '../queries/schedule.query'
import { setScheduleEnabled } from '../services/schedule.service'
import { useInvalidate, useProject } from './use-resources'

export function useRuns(id: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.runs(project, id), queryFn: () => listRuns(project, id), refetchInterval: 30_000 })
}

export function useSetScheduleEnabled(id: string) {
  const project = useProject()
  const invalidate = useInvalidate('schedules')
  return useMutation({ mutationFn: (enabled: boolean) => setScheduleEnabled(project, id, enabled), onSuccess: invalidate })
}
