import { ok } from '../services/api.service'
import { inProject } from './resource.query'

const stack = (project: string, name: string) => inProject(project).stacks({ stack: name })

/** A stack with its status, outputs and resources. Stacks go by name. */
export const getStack = (project: string, name: string) => ok(stack(project, name).get())

/** Each resource next to what the stack made: in sync, modified (with the differences) or deleted. */
export const getDrift = (project: string, name: string) => ok(stack(project, name).drift.get())
