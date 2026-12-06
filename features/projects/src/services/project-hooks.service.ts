import type { QuotaResource } from '../db/projects.schema'

/**
 * What a feature does for the projects feature, registered once when it loads:
 * `registerProjectHooks({ name: 'instances', onProjectDelete, countUsage })`.
 */
export type ProjectHooks = {
  /** Unique per feature; the cleanup job records which hooks have run by it. */
  name: string
  /** Removes the feature's resources in a deleted project (terminate, delete). Must be safe to run twice. */
  onProjectDelete?: (projectId: string) => Promise<void>
  /** How much of each quota the project's resources use now, for `quotas/reconcile`. */
  countUsage?: (projectId: string) => Promise<Partial<Record<QuotaResource, number>>>
}

export const projectHooks: ProjectHooks[] = []

export const registerProjectHooks = (hooks: ProjectHooks) => {
  if (projectHooks.some((h) => h.name === hooks.name)) throw new Error(`Project hooks named ${hooks.name} are registered twice.`)
  projectHooks.push(hooks)
}
