import type { z } from 'zod'
import type { Principal } from '@cloudhatch/core/middlewares/guard'

/** Who acts, and in which project. */
export type ResourceContext = { projectId: string; principal: Principal | null; actor: string }

export type Attributes = Record<string, unknown>

/**
 * A kind of resource a stack can declare. Its functions call the feature's own services; they add no logic.
 * A create or delete that a feature runs as a job returns at once, and the stack engine waits on `read`.
 */
export type ResourceType<I extends Record<string, unknown> = Record<string, unknown>> = {
  /** `cloudhatch::<service>::<resource>`, such as `cloudhatch::compute::instance`. */
  type: string
  description: string
  input: z.ZodType<I>
  /** The attributes `${attr:name.field}` can read, with what each is. Every type has `id`. */
  outputs: Record<string, string>
  /** Properties whose change needs a new resource. Without `update`, every change does. */
  replaceOn?: (keyof I & string)[]
  /**
   * The property that must be unique in the project: `name` by default when the input has one, false when
   * nothing is. A replacement that keeps it deletes the old resource first; otherwise the new one is made
   * first and the old one deleted once the apply succeeds, so a rollback can keep the old one.
   */
  uniqueName?: (keyof I & string) | false
  create: (ctx: ResourceContext, input: I) => Promise<{ id: string; attributes: Attributes }>
  /**
   * The resource as it is now: its properties as the input names them, its attributes, and whether it is
   * ready (a job finished making it) or failed. Undefined once it's gone.
   */
  read: (ctx: ResourceContext, id: string) => Promise<{ input: Partial<I>; attributes: Attributes; ready: boolean; failed?: string } | undefined>
  update?: (ctx: ResourceContext, id: string, input: I) => Promise<void>
  delete: (ctx: ResourceContext, id: string) => Promise<void>
}
