import { and, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { record } from '@cloudhatch/feature-iam'
import { enqueue } from '@cloudhatch/jobs'
import { DEFAULT_DAILY_LIMIT } from '../consts/email.const'
import { emailDomains, emailEvents, emailLimits, emailMessages } from '../db/email.schema'

export type NewMessage = { from: string; fromName?: string; to: string[]; replyTo?: string; subject: string; text?: string; html?: string }

const DAY_MS = 86_400_000
const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase()

export const dailyLimit = async (projectId: string) =>
  (await db.select().from(emailLimits).where(eq(emailLimits.projectId, projectId)).get())?.perDay ?? DEFAULT_DAILY_LIMIT

export async function setDailyLimit(projectId: string, perDay: number, principal: Principal) {
  await db.insert(emailLimits).values({ projectId, perDay }).onConflictDoUpdate({ target: emailLimits.projectId, set: { perDay } })
  await record(principal, { projectId, resourceType: 'project', resourceId: projectId, action: 'email.limit.set', message: String(perDay) })
}

/** Recipients the project sent to in the last day, counting each one. */
async function sentToday(projectId: string) {
  const rows = await db
    .select({ to: emailMessages.to })
    .from(emailMessages)
    .where(and(eq(emailMessages.projectId, projectId), gte(emailMessages.createdAt, new Date(Date.now() - DAY_MS))))
  return rows.reduce((n, r) => n + r.to.length, 0)
}

/**
 * Queues a message for delivery. Refuses (with the reason) a sender whose domain isn't verified in the
 * project, recipients that bounced before (the suppression list), and a message over the daily limit.
 */
export async function sendMessage(projectId: string, message: NewMessage, principal: Principal) {
  const domain = await db
    .select()
    .from(emailDomains)
    .where(and(eq(emailDomains.projectId, projectId), eq(emailDomains.name, domainOf(message.from))))
    .get()
  if (domain?.status !== 'verified') return { error: 400, message: `${domainOf(message.from)} is not a verified sending domain in this project.` } as const
  const to = [...new Set(message.to.map((a) => a.toLowerCase()))]
  const suppressed = await db
    .selectDistinct({ recipient: emailEvents.recipient })
    .from(emailEvents)
    .where(and(eq(emailEvents.projectId, projectId), inArray(emailEvents.type, ['bounce', 'complaint']), inArray(emailEvents.recipient, to)))
  if (suppressed.length)
    return {
      error: 400,
      message: `These addresses bounced or complained before, so they are not sent to: ${suppressed.map((s) => s.recipient).join(', ')}.`,
    } as const
  const limit = await dailyLimit(projectId)
  if ((await sentToday(projectId)) + to.length > limit) return { error: 429, message: `The project's limit of ${limit} recipients a day is reached.` } as const
  const from = message.fromName ? `"${message.fromName.replaceAll('"', '')}" <${message.from}>` : message.from
  const [saved] = await db
    .insert(emailMessages)
    .values({ projectId, domainId: domain.id, from, to, replyTo: message.replyTo, subject: message.subject, text: message.text, html: message.html })
    .returning({ id: emailMessages.id, status: emailMessages.status, createdAt: emailMessages.createdAt })
  await enqueue({ kind: 'email.send', resourceType: 'email-message', resourceId: saved!.id, projectId, actor: principal.id })
  return saved!
}

const listed = {
  id: emailMessages.id,
  from: emailMessages.from,
  to: emailMessages.to,
  subject: emailMessages.subject,
  status: emailMessages.status,
  error: emailMessages.error,
  sentAt: emailMessages.sentAt,
  createdAt: emailMessages.createdAt,
}

/** The project's messages, newest first, 100 at a time; `before` is the oldest `createdAt` of the page before. */
export const listMessages = (projectId: string, before?: Date) =>
  db
    .select(listed)
    .from(emailMessages)
    .where(and(eq(emailMessages.projectId, projectId), before ? lt(emailMessages.createdAt, before) : undefined))
    .orderBy(desc(emailMessages.createdAt))
    .limit(100)

export const getMessage = (projectId: string, id: string) =>
  db
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.projectId, projectId), eq(emailMessages.id, id)))
    .get()

/** The bounce and complaint log, and every delivery and failure, newest first. */
export const listEvents = (projectId: string, { type, recipient }: { type?: (typeof emailEvents.$inferSelect)['type']; recipient?: string }) =>
  db
    .select()
    .from(emailEvents)
    .where(
      and(
        eq(emailEvents.projectId, projectId),
        type ? eq(emailEvents.type, type) : undefined,
        recipient ? eq(emailEvents.recipient, recipient.toLowerCase()) : undefined,
      ),
    )
    .orderBy(desc(emailEvents.id))
    .limit(500)
