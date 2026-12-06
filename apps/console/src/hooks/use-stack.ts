import { useMutation, useQuery } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getDrift, getStack } from '../queries/stack.query'
import type { StackValues } from '../schemas/stack.schema'
import { applyStack, planStack } from '../services/stack.service'
import { isMoving } from '../utils/status.util'
import { useInvalidate, useProject } from './use-resources'

/** A stack in full; reloads while it applies, rolls back or deletes. */
export function useStack(name: string) {
  const project = useProject()
  return useQuery({
    queryKey: QUERY_KEYS.stack(project, name),
    queryFn: () => getStack(project, name),
    refetchInterval: (q) => (isMoving(q.state.data?.status) ? 2000 : false),
  })
}

/** Drift is read only when its tab opens, since it asks every resource. */
export function useDrift(name: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.drift(project, name), queryFn: () => getDrift(project, name), staleTime: 0 })
}

export function usePlanStack() {
  const project = useProject()
  return useMutation({ mutationFn: (v: StackValues) => planStack(project, v) })
}

export function useApplyStack() {
  const project = useProject()
  const invalidate = useInvalidate('stacks')
  return useMutation({ mutationFn: (v: StackValues) => applyStack(project, v), onSuccess: invalidate })
}
