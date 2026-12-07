import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import type { Handlers, Job } from '@cloudhatch/jobs'
import { projectQuotas } from '../../db/projects.schema'
import { projectHooks } from '../project-hooks.service'

// `project.delete`: after a project is soft-deleted, runs each feature's `onProjectDelete`, one per step,
// noting each that finished in the job's state, so a restart reruns only the one that was running. Then
// zeroes the project's quota use.
async function cleanUp(job: Job) {
  const done = (job.state.done as string[] | undefined) ?? []
  const next = projectHooks.find((h) => h.onProjectDelete && !done.includes(h.name))
  if (next) {
    await next.onProjectDelete!(job.resourceId)
    return { next: 'start', state: { done: [...done, next.name] } }
  }
  await db.update(projectQuotas).set({ used: 0 }).where(eq(projectQuotas.projectId, job.resourceId))
  return { done: true as const, state: { done } }
}

export const projectJobs: Handlers = { 'project.delete': cleanUp }
