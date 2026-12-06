import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { getMetrics, getResource, listActivity, listProjects, listResources } from '../queries/resource.query'
import { createResource, deleteResource } from '../services/resource.service'
import { useConsole } from '../stores/console.store'
import type { Resource } from '../types/resource.type'

/** The current project's ID; the shell renders screens only once it is set. */
export const useProject = () => useConsole((s) => s.project)!

/** The projects; the shell asks only once someone is signed in. */
export const useProjects = (enabled = true) => useQuery({ queryKey: QUERY_KEYS.projects, queryFn: listProjects, enabled })

// Statuses that are on their way somewhere: the list reloads every few seconds while one shows.
const MOVING = /ing$/

const refetchWhileMoving = (rows: Resource[] | Resource | undefined) =>
  [rows ?? []].flat().some((r) => typeof r.status === 'string' && MOVING.test(r.status)) ? 2000 : false

export function useResources<T extends Resource = Resource>(kind: string) {
  const project = useProject()
  return useQuery({
    queryKey: QUERY_KEYS.resources(project, kind),
    queryFn: () => listResources<T>(project, kind),
    refetchInterval: (q) => refetchWhileMoving(q.state.data),
  })
}

export function useResource<T extends Resource = Resource>(kind: string, id: string) {
  const project = useProject()
  return useQuery({
    queryKey: QUERY_KEYS.resource(project, kind, id),
    queryFn: () => getResource<T>(project, kind, id),
    refetchInterval: (q) => refetchWhileMoving(q.state.data),
  })
}

export function useMetrics(kind: string, id: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.metrics(project, kind, id), queryFn: () => getMetrics(project, kind, id), refetchInterval: 60_000 })
}

export function useActivity(resourceId?: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.activity(project, resourceId), queryFn: () => listActivity(project, resourceId) })
}

/** Reloads a kind's list, its rows and the activity after a change. */
export function useInvalidate(kind: string) {
  const project = useProject()
  const client = useQueryClient()
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: QUERY_KEYS.resources(project, kind) }),
      client.invalidateQueries({ queryKey: QUERY_KEYS.activity(project) }),
    ])
}

export function useCreateResource<T extends Resource>(kind: string) {
  const project = useProject()
  const invalidate = useInvalidate(kind)
  return useMutation({ mutationFn: (body: object) => createResource<T>(project, kind, body), onSuccess: invalidate })
}

/** Deletes several at once; the list reloads when all are done. */
export function useDeleteResources(kind: string) {
  const project = useProject()
  const invalidate = useInvalidate(kind)
  return useMutation({ mutationFn: (ids: string[]) => Promise.all(ids.map((id) => deleteResource(project, kind, id))), onSettled: invalidate })
}
