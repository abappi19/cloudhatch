import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/feature-activity'
import type { Handler, Handlers, Job, Step } from '@cloudhatch/jobs'
import { type ResourceContext, resourceType } from '@cloudhatch/resources'
import { stackResources, stacks } from '../db/stacks.schema'
import type { StackJobState } from '../types/job-state.type'
import { lookupIn } from '../utils/plan.util'
import { dependencies, parseTemplate, resolve, UNKNOWN } from '../utils/template.util'
import { stackResourceRows } from './stacks.service'

const POLL_MS = 2000
const MAX_POLLS = 450 // 15 minutes

const rowOf = (stackId: string, name: string) =>
  db
    .select()
    .from(stackResources)
    .where(and(eq(stackResources.stackId, stackId), eq(stackResources.name, name)))
    .get()

const typeOf = (type: string) => {
  const found = resourceType(type)
  if (!found) throw new Error(`There is no resource type ${type}.`)
  return found
}

const finishStack = async (job: Job, values: Partial<typeof stacks.$inferInsert>, action: string, message?: string) => {
  await db
    .update(stacks)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(stacks.id, job.resourceId))
  await recordActivity({ projectId: job.projectId!, resourceType: 'stack', resourceId: job.resourceId, action, actor: 'system', message })
}

/** Waits on `step` again, until it has waited 15 minutes. */
const poll = (state: StackJobState, step: string, what: string): Step => {
  if (state.polls >= MAX_POLLS) throw new Error(`${what} took longer than 15 minutes.`)
  return { next: step, state: { ...state, polls: state.polls + 1 }, delayMs: POLL_MS }
}
const advance = (state: StackJobState): Step => ({ next: 'start', state: { ...state, i: state.i + 1, polls: 0 } })

/** Runs one step; an error in an apply turns into a rollback, an error in a delete fails the stack. */
const guarded =
  (run: (job: Job, state: StackJobState, ctx: ResourceContext) => Promise<Step>): Handler =>
  async (job) => {
    const state = job.state as StackJobState
    const ctx: ResourceContext = { projectId: job.projectId!, principal: state.principal, actor: job.actor }
    try {
      return await run(job, state, ctx)
    } catch (error) {
      const message = (error as Error).message
      const op = state.ops[state.i]
      const reason = op ? `${op.op} ${op.name}: ${message}` : message
      if (state.mode === 'apply') {
        await db.update(stacks).set({ status: 'rolling-back', statusReason: reason }).where(eq(stacks.id, job.resourceId))
        return { next: 'rollback', state: { ...state, error: reason, polls: 0 } }
      }
      await finishStack(job, { status: 'failed', statusReason: reason }, 'stack.delete.failed', reason)
      return { done: true }
    }
  }

const start = guarded(async (job, state, ctx) => {
  const op = state.ops[state.i]
  const template = parseTemplate(state.template || 'resources: {}')
  if (!op) {
    if (state.mode === 'delete') {
      await db.delete(stacks).where(eq(stacks.id, job.resourceId))
      await recordActivity({ projectId: job.projectId!, resourceType: 'stack', resourceId: job.resourceId, action: 'stack.deleted', actor: 'system' })
      return { done: true }
    }
    const rows = new Map((await stackResourceRows(job.resourceId)).map((r) => [r.name, r]))
    const outputs = resolve(template.outputs, lookupIn(rows, state.params)) as Record<string, unknown>
    await finishStack(job, { template: state.template, parameters: state.params, outputs, status: 'applied', statusReason: null }, 'stack.applied')
    return { done: true }
  }
  const row = await rowOf(job.resourceId, op.name)
  if (op.op === 'delete') {
    if (!row) return advance(state)
    if (await typeOf(row.type).read(ctx, row.physicalId)) await typeOf(row.type).delete(ctx, row.physicalId)
    return { next: 'gone', state }
  }
  // A create that ran before a crash left its row: go on to waiting for it.
  // A replacement keeps the old resource as `<name>#old` until the apply succeeds, then deletes it.
  if (op.op === 'create' && op.replaces && row && !(await rowOf(job.resourceId, `${op.name}#old`))) {
    await db
      .update(stackResources)
      .set({ name: `${op.name}#old` })
      .where(eq(stackResources.id, row.id))
    return { next: 'start', state }
  }
  if (op.op === 'create' && row) return { next: 'wait', state }
  const declared = template.resources[op.name]!
  const type = typeOf(declared.type)
  const rows = new Map((await stackResourceRows(job.resourceId)).map((r) => [r.name, r]))
  const properties = resolve(declared.properties, lookupIn(rows, state.params)) as Record<string, unknown>
  const waiting = Object.entries(properties).find(([, v]) => v === UNKNOWN)
  if (waiting) throw new Error(`Property ${waiting[0]} refers to a resource that wasn't made.`)
  const parsed = type.input.safeParse(properties)
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  if (op.op === 'update') {
    await type.update!(ctx, row!.physicalId, parsed.data)
    await db
      .update(stackResources)
      .set({ inputs: properties, dependsOn: dependencies(template)[op.name] })
      .where(eq(stackResources.id, row!.id))
    return { next: 'wait', state }
  }
  const made = await type.create(ctx, parsed.data)
  await db.insert(stackResources).values({
    stackId: job.resourceId,
    name: op.name,
    type: declared.type,
    physicalId: made.id,
    inputs: properties,
    attributes: made.attributes,
    dependsOn: dependencies(template)[op.name],
  })
  return { next: 'wait', state: { ...state, created: [...state.created, op.name] } }
})

/** Waits until the resource a create or update started is ready, then keeps its attributes. */
const wait = guarded(async (job, state, ctx) => {
  const row = (await rowOf(job.resourceId, state.ops[state.i]!.name))!
  const now = await typeOf(row.type).read(ctx, row.physicalId)
  if (!now) throw new Error(`${row.physicalId} disappeared while it was being made.`)
  if (now.failed) throw new Error(now.failed)
  if (!now.ready) return poll(state, 'wait', `Making ${row.physicalId}`)
  await db.update(stackResources).set({ attributes: now.attributes }).where(eq(stackResources.id, row.id))
  return advance(state)
})

/** Waits until a deleted resource is gone, then forgets it. */
const gone = guarded(async (job, state, ctx) => {
  const row = (await rowOf(job.resourceId, state.ops[state.i]!.name))!
  if (await typeOf(row.type).read(ctx, row.physicalId)) return poll(state, 'gone', `Deleting ${row.physicalId}`)
  await db.delete(stackResources).where(eq(stackResources.id, row.id))
  return advance(state)
})

/**
 * Deletes what this apply made, newest first, then marks the stack rolled back. Updates aren't undone,
 * and a resource replaced by deleting it first stays deleted; one replaced
 * by making the new one first is kept, under its own name again.
 */
const rollback: Handler = async (job) => {
  const state = job.state as StackJobState
  const ctx: ResourceContext = { projectId: job.projectId!, principal: state.principal, actor: job.actor }
  const name = state.created.at(-1)
  try {
    if (!name) {
      // The resources a replacement kept take their names back.
      for (const old of (await stackResourceRows(job.resourceId)).filter((r) => r.name.endsWith('#old')))
        if (!(await rowOf(job.resourceId, old.name.slice(0, -4))))
          await db
            .update(stackResources)
            .set({ name: old.name.slice(0, -4) })
            .where(eq(stackResources.id, old.id))
      await finishStack(job, { status: 'rolled-back', statusReason: state.error }, 'stack.rolled-back', state.error)
      return { done: true }
    }
    const row = await rowOf(job.resourceId, name)
    const type = row && typeOf(row.type)
    if (row && type && (await type.read(ctx, row.physicalId))) {
      if (job.step === 'rollback') await type.delete(ctx, row.physicalId)
      if (state.polls >= MAX_POLLS) throw new Error(`Deleting ${row.physicalId} took longer than 15 minutes.`)
      return { next: 'rollback-gone', state: { ...state, polls: state.polls + 1 }, delayMs: job.step === 'rollback' ? 0 : POLL_MS }
    }
    if (row) await db.delete(stackResources).where(eq(stackResources.id, row.id))
    return { next: 'rollback', state: { ...state, created: state.created.slice(0, -1), polls: 0 } }
  } catch (error) {
    const reason = `${state.error}. The rollback stopped at ${name}: ${(error as Error).message}`
    await finishStack(job, { status: 'failed', statusReason: reason }, 'stack.rollback.failed', reason)
    return { done: true }
  }
}

const steps = { start, wait, gone, rollback, 'rollback-gone': rollback }

/** The stack jobs: each runs one step of the plan at a time, so a restart picks up at the step it was on. */
export const stackHandlers: Handlers = {
  'stack.apply': (job) => steps[job.step as keyof typeof steps](job),
  'stack.delete': (job) => steps[job.step as keyof typeof steps](job),
}
