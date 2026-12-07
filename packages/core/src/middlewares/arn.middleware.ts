import { Elysia, ElysiaStatus } from 'elysia'
import { addArns } from '../utils/arn.util'

/** Puts an `arn` on every resource a route returns. Mounted before the routes, so it applies to all of them. */
export const arns = new Elysia({ name: 'arns' }).onAfterHandle({ as: 'global' }, ({ response, params }) => {
  // `status(201, row)` wraps the row.
  addArns(response instanceof ElysiaStatus ? response.response : response, (params as { project?: string } | undefined)?.project)
})
