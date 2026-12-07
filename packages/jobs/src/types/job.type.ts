import type { jobs } from '@cloudhatch/db/schema/jobs.schema'

export type Job = typeof jobs.$inferSelect
type State = Record<string, unknown>

/**
 * What a step returns: the next step (now, or after `delayMs` to poll something slow such as an Incus
 * operation, without holding the lease), or that the job is done. `state` replaces the job's state.
 */
export type Step = { next: string; state?: State; delayMs?: number } | { done: true; state?: State }

/** Runs the job's current `step` once. It must be safe to run twice: a crash runs the step again. */
export type Handler = (job: Job) => Promise<Step>
/** The handler for each job `kind`. */
export type Handlers = Record<string, Handler>
