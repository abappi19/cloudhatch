import { useMutation, useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listInstanceTypes } from '../queries/instance-type.query'
import { type InstanceAction, launchInstance, runInstanceAction } from '../services/instance.service'
import type { LaunchValues } from '../schemas/launch-instance.schema'
import { useInvalidate, useProject } from './use-resources'

export const useInstanceTypes = () => useQuery({ queryKey: QUERY_KEYS.instanceTypes, queryFn: listInstanceTypes, staleTime: Infinity })

export function useLaunchInstance() {
  const project = useProject()
  const invalidate = useInvalidate('instances')
  return useMutation({ mutationFn: (values: LaunchValues) => launchInstance(project, values), onSuccess: invalidate })
}

/** Runs one action on several instances. */
export function useInstanceAction() {
  const project = useProject()
  const invalidate = useInvalidate('instances')
  return useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: InstanceAction }) => Promise.all(ids.map((id) => runInstanceAction(project, id, action))),
    onSettled: invalidate,
  })
}
