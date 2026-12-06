import type { Principal } from '@cloudhatch/core/middlewares/guard'
import type { Params } from '../utils/template.util'

export type Op = { op: 'create' | 'update' | 'delete'; name: string }

/** What a `stack.apply` or `stack.delete` job carries from step to step. */
export type StackJobState = {
  mode: 'apply' | 'delete'
  template: string
  params: Params
  ops: Op[]
  /** The op running now. */
  i: number
  /** What this apply made, for a rollback. */
  created: string[]
  /** How often the running op has waited on its resource. */
  polls: number
  principal: Principal | null
  error?: string
}
