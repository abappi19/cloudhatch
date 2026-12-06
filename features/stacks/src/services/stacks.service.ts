import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import { enqueue } from '@cloudhatch/jobs'
import { resourceType } from '@cloudhatch/resources'
import { type Stack, stackResources, stacks } from '../db/stacks.schema'
import { type Change, plan } from '../utils/plan.util'
import { type Params, parameterValues, parseTemplate } from '../utils/template.util'
import type { Op, StackJobState } from '../types/job-state.type'

export const listStacks = (projectId: string) => db.select().from(stacks).where(eq(stacks.projectId, projectId)).orderBy(stacks.name)

export const findStack = (projectId: string, name: string) =>
  db
    .select()
    .from(stacks)
    .where(and(eq(stacks.projectId, projectId), eq(stacks.name, name)))
    .get()

export const stackResourceRows = (stackId: string) =>
  db.select().from(stackResources).where(eq(stackResources.stackId, stackId)).orderBy(stackResources.createdAt)

const busy = (stack: Stack | undefined) => stack && ['applying', 'rolling-back', 'deleting'].includes(stack.status)

/** The change set applying `text` with `given` parameters would make to the stack (a new one when it doesn't exist). */
export async function planStack(projectId: string, name: string, text: string, given: Params) {
  const template = parseTemplate(text)
  const params = parameterValues(template, given)
  const stack = await findStack(projectId, name)
  return { template, params, stack, changes: plan(template, params, stack ? await stackResourceRows(stack.id) : [], resourceType) }
}

/**
 * The steps that carry out a change set. A replacement makes the new resource first and deletes the old one
 * (kept as `<name>#old`) after everything else is made, so a rollback can keep it; one whose unique name
 * stays the same has to delete the old one first.
 */
function opsOf(changes: Change[]): Op[] {
  const main = changes.flatMap((c): Op[] => {
    if (c.action === 'no-op' || c.action === 'delete') return []
    if (c.action !== 'replace') return [{ op: c.action, name: c.name }]
    return c.deleteFirst
      ? [
          { op: 'delete', name: c.name },
          { op: 'create', name: c.name },
        ]
      : [{ op: 'create', name: c.name, replaces: true }]
  })
  const old = changes
    .filter((c) => c.action === 'replace' && !c.deleteFirst)
    .reverse()
    .map((c): Op => ({ op: 'delete', name: `${c.name}#old` }))
  return [...main, ...old, ...changes.filter((c) => c.action === 'delete').map((c): Op => ({ op: 'delete', name: c.name }))]
}

/** Plans, then starts the `stack.apply` job that carries the plan out. Returns the stack and its change set. */
export async function applyStack(projectId: string, name: string, text: string, given: Params, principal: Principal | null) {
  const { params, stack: existing, changes } = await planStack(projectId, name, text, given)
  if (busy(existing)) throw status(409, { message: `Stack ${name} is ${existing!.status}; wait for it to finish.` })
  const stack = existing
    ? (await db.update(stacks).set({ status: 'applying', statusReason: null, updatedAt: new Date() }).where(eq(stacks.id, existing.id)).returning())[0]!
    : (await db.insert(stacks).values({ projectId, name, template: '', status: 'applying' }).returning())[0]!
  const state: StackJobState = { mode: 'apply', template: text, params, ops: opsOf(changes), i: 0, created: [], polls: 0, principal }
  const actor = principal?.id ?? 'system'
  await enqueue({ kind: 'stack.apply', resourceType: 'stack', resourceId: stack.id, projectId, actor, state })
  await recordActivity({ projectId, resourceType: 'stack', resourceId: stack.id, action: 'stack.apply', actor, message: summary(changes) })
  return { stack, changes }
}

const summary = (changes: Change[]) =>
  (['create', 'update', 'replace', 'delete'] as const)
    .map((a) => [a, changes.filter((c) => c.action === a).length] as const)
    .filter(([, n]) => n)
    .map(([a, n]) => `${n} to ${a}`)
    .join(', ') || 'no changes'

/** Starts deleting the stack's resources, dependents first, then the stack. */
export async function deleteStack(stack: Stack, principal: Principal | null) {
  if (busy(stack)) throw status(409, { message: `Stack ${stack.name} is ${stack.status}; wait for it to finish.` })
  await db.update(stacks).set({ status: 'deleting', statusReason: null, updatedAt: new Date() }).where(eq(stacks.id, stack.id))
  const rows = await stackResourceRows(stack.id)
  const changes = plan({ parameters: {}, resources: {}, outputs: {} }, {}, rows, resourceType)
  const state: StackJobState = {
    mode: 'delete',
    template: stack.template,
    params: stack.parameters,
    ops: opsOf(changes),
    i: 0,
    created: [],
    polls: 0,
    principal,
  }
  const actor = principal?.id ?? 'system'
  await enqueue({ kind: 'stack.delete', resourceType: 'stack', resourceId: stack.id, projectId: stack.projectId, actor, state })
  await recordActivity({ projectId: stack.projectId, resourceType: 'stack', resourceId: stack.id, action: 'stack.delete', actor })
}

/** Each resource compared with what the stack made: in sync, changed outside the stack (with the properties), or deleted. */
export async function drift(stack: Stack, principal: Principal | null) {
  const ctx = { projectId: stack.projectId, principal, actor: principal?.id ?? 'system' }
  return Promise.all(
    (await stackResourceRows(stack.id)).map(async (row) => {
      const now = await resourceType(row.type)?.read(ctx, row.physicalId)
      if (!now) return { name: row.name, type: row.type, id: row.physicalId, status: 'deleted' as const }
      const differences = Object.keys(now.input).filter((k) => k in row.inputs && JSON.stringify(now.input[k]) !== JSON.stringify(row.inputs[k]))
      return { name: row.name, type: row.type, id: row.physicalId, status: differences.length ? ('modified' as const) : ('in-sync' as const), differences }
    }),
  )
}
