import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listActivity, listProjects, listResources } from '../queries/resource.query'
import { deleteResource } from '../services/resource.service'
import { useConsole } from '../stores/console.store'
import type { Resource } from '../types/resource.type'
import { isMoving, statusOf } from '../utils/status.util'

/** The current project's ID; the shell renders screens only once it is set. */
export const useProject = () => useConsole((s) => s.project)!

/** The projects; the shell asks only once someone is signed in. */
export const useProjects = (enabled = true) => useQuery({ queryKey: QUERY_KEYS.projects, queryFn: listProjects, enabled })

// The list reloads every few seconds while a row is on its way somewhere.
const refetchWhileMoving = (rows: Resource[] | Resource | undefined) => ([rows ?? []].flat().some((r) => isMoving(statusOf(r))) ? 2000 : false)

export function useResources<T extends Resource = Resource>(kind: string) {
  const project = useProject()
  return useQuery({
    queryKey: QUERY_KEYS.resources(project, kind),
    queryFn: () => listResources<T>(project, kind),
    refetchInterval: (q) => refetchWhileMoving(q.state.data),
  })
}

/** One row of a kind, from its list, which keeps reloading while the row is on its way somewhere. */
export function useResource<T extends Resource = Resource>(kind: string, id: string) {
  const list = useResources<T>(kind)
  const row = list.data?.find((r) => r.id === id)
  const missing = list.isSuccess && !row ? new Error(`There's no resource ${id} in this project. It may have been deleted.`) : null
  return { data: row, error: list.error ?? missing, isPending: list.isPending }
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

/** Deletes several at once; the list reloads when all are done. */
export function useDeleteResources(kind: string) {
  const project = useProject()
  const invalidate = useInvalidate(kind)
  return useMutation({ mutationFn: (rows: Resource[]) => Promise.all(rows.map((r) => deleteResource(project, kind, r))), onSettled: invalidate })
}

/** A create call for a kind; the list and activity reload once it's accepted. */
export function useCreate<V, R>(kind: string, create: (project: string, values: V) => Promise<R>) {
  const project = useProject()
  const invalidate = useInvalidate(kind)
  return useMutation({ mutationFn: (values: V) => create(project, values), onSuccess: invalidate })
}

/**
 * Resolves once row `id` of `kind` is no longer pending, reloading the list on the way. A resource made in a
 * dialog is picked at once, as in AWS, and the API refuses to launch into a subnet that is still pending.
 */
export function useWhenAvailable(kind: string) {
  const project = useProject()
  const client = useQueryClient()
  return async (id: string) => {
    for (let i = 0; i < 40; i++) {
      const rows = await client.fetchQuery({ queryKey: QUERY_KEYS.resources(project, kind), queryFn: () => listResources(project, kind), staleTime: 0 })
      const row = rows.find((r) => r.id === id)
      if (!row || statusOf(row) !== 'pending') return
      await new Promise((done) => setTimeout(done, 500))
    }
  }
}
