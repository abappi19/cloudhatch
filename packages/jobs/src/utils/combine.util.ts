import type { Handlers } from '../types/job.type'

/** Every feature's handlers in one set for the worker. Two features claiming the same job kind is a bug, so it throws. */
export function combineHandlers(...sets: Handlers[]): Handlers {
  const all: Handlers = {}
  for (const set of sets)
    for (const [kind, handler] of Object.entries(set)) {
      if (all[kind]) throw new Error(`Two features handle the job kind ${kind}.`)
      all[kind] = handler
    }
  return all
}
