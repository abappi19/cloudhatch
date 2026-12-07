import { inProject } from '../queries/resource.query'
import type { StackValues } from '../schemas/stack.schema'
import { ok } from './api.service'

const stack = (project: string, name: string) => inProject(project).stacks({ stack: name })

/** The change set applying the template would make, without making it. */
export const planStack = (project: string, { name, template }: StackValues) => ok(stack(project, name).plan.post({ template }))

/** Applies the template as a job: the stack is made, or changed to match, rolling back on failure. */
export const applyStack = (project: string, { name, template }: StackValues) => ok(stack(project, name).put({ template }))
