import { useMutation, useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listRuns, previewSchedule } from '../queries/schedule.query'
import { useDebounced } from './use-debounced'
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

/** The next 5 runs of what's typed so far, asked once the typing pauses. */
export function useSchedulePreview(cron: string, timeZone: string) {
  const project = useProject()
  const [c, tz] = useDebounced([cron.trim(), timeZone] as const)
  return useQuery({ queryKey: QUERY_KEYS.schedulePreview(project, c, tz), queryFn: () => previewSchedule(project, c, tz), enabled: !!c, staleTime: 60_000 })
}
