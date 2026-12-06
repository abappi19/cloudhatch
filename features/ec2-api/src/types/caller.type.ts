import type { Xml } from '../utils/xml.util'
import type { Params } from '../utils/query.util'

/** Who calls, in which project. */
export type Caller = { projectId: string; actor: string }

/** One EC2 action: its parameters in, its response's elements out. */
export type Action = (caller: Caller, params: Params) => Promise<Record<string, Xml>>
