import { resolveMx as dnsResolveMx, resolveTxt as dnsResolveTxt } from 'node:dns/promises'
import { and, eq } from 'drizzle-orm'
import nodemailer from 'nodemailer'
import { db } from '@cloudhatch/db'
import { recordActivity } from '@cloudhatch/activity-log'
import { unseal } from '@cloudhatch/feature-iam'
import type { Handlers } from '@cloudhatch/jobs'
import { SMTP_RELAY, VERIFY_EVERY_MS, VERIFY_FOR_MS, VERIFY_PREFIX } from '../consts/email.const'
import { type EmailMessage, emailDomains, emailEvents, emailMessages } from '../db/email.schema'

type Deps = {
  /** An SMTP URL to send everything through; undefined sends to each recipient domain's MX. */
  relay?: string
  resolveTxt?: (name: string) => Promise<string[][]>
  resolveMx?: (domain: string) => Promise<{ exchange: string; priority: number }[]>
  mxPort?: number
}
type SmtpError = Error & { responseCode?: number }

const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1)

/** The `email.domain.verify` and `email.send` jobs. */
export function emailHandlers({ relay = SMTP_RELAY, resolveTxt = dnsResolveTxt, resolveMx = dnsResolveMx, mxPort = 25 }: Deps = {}): Handlers {
  const txt = async (name: string) => (await resolveTxt(name).catch(() => [])).map((parts) => parts.join(''))
  const event = (message: EmailMessage, type: (typeof emailEvents.$inferInsert)['type'], recipient: string, detail?: string) =>
    db.insert(emailEvents).values({ projectId: message.projectId, messageId: message.id, type, recipient, detail })

  // Where each recipient's mail goes: everything through the relay, or per domain to its best MX.
  async function routes(to: string[]) {
    if (relay) return [{ transport: nodemailer.createTransport(relay), to }]
    const byDomain = Map.groupBy(to, domainOf)
    return Promise.all(
      [...byDomain].map(async ([domain, rcpts]) => {
        const [mx] = (await resolveMx(domain).catch(() => [])).toSorted((a, b) => a.priority - b.priority)
        // No MX: the domain itself takes mail (RFC 5321, 5.1).
        const host = mx?.exchange ?? domain
        // Receivers' certificates are often self-signed; STARTTLS is still used when offered, as MTAs do.
        return { transport: nodemailer.createTransport({ host, port: mxPort, secure: false, tls: { rejectUnauthorized: false } }), to: rcpts }
      }),
    )
  }

  return {
    // Checks a pending domain's DNS every few minutes until both its records are there, or gives up.
    'email.domain.verify': async (job) => {
      const domain = await db.select().from(emailDomains).where(eq(emailDomains.id, job.resourceId)).get()
      if (domain?.status !== 'pending') return { done: true }
      const token = (await txt(`${VERIFY_PREFIX}.${domain.name}`)).includes(domain.verificationToken)
      const dkim = (await txt(`${domain.dkimSelector}._domainkey.${domain.name}`)).some((r) => r.replaceAll(' ', '').includes(`p=${domain.dkimPublicKey}`))
      const log = (action: string, message?: string) =>
        recordActivity({ projectId: domain.projectId, resourceType: 'email-domain', resourceId: domain.id, action, actor: 'system', message })
      if (token && dkim) {
        await db.update(emailDomains).set({ status: 'verified', verifiedAt: new Date() }).where(eq(emailDomains.id, domain.id))
        await log('email-domain.verified')
        return { done: true }
      }
      if (Date.now() - domain.createdAt.getTime() > VERIFY_FOR_MS) {
        await db.update(emailDomains).set({ status: 'failed' }).where(eq(emailDomains.id, domain.id))
        await log('email-domain.failed', `${token ? 'The DKIM record' : 'The verification record'} was not found in 72 hours.`)
        return { done: true }
      }
      return { next: 'start', delayMs: VERIFY_EVERY_MS }
    },

    // Signs the message with its domain's DKIM key and hands it over. A recipient refused for good (5xx) is a
    // bounce; a temporary failure retries the job, and fails it on the last attempt. Recipients that already
    // have an outcome are skipped, so a retry doesn't send twice.
    'email.send': async (job) => {
      const message = await db.select().from(emailMessages).where(eq(emailMessages.id, job.resourceId)).get()
      if (message?.status !== 'queued') return { done: true }
      const domain = (await db.select().from(emailDomains).where(eq(emailDomains.id, message.domainId)).get())!
      const done = new Set(
        (
          await db
            .select({ r: emailEvents.recipient })
            .from(emailEvents)
            .where(and(eq(emailEvents.messageId, message.id)))
        ).map((e) => e.r),
      )
      const lastTry = job.attempts + 1 >= job.maxAttempts
      let retry: SmtpError | undefined
      for (const { transport, to } of await routes(message.to.filter((r) => !done.has(r)))) {
        try {
          const info = await transport.sendMail({
            from: message.from,
            to,
            replyTo: message.replyTo ?? undefined,
            subject: message.subject,
            text: message.text ?? undefined,
            html: message.html ?? undefined,
            dkim: { domainName: domain.name, keySelector: domain.dkimSelector, privateKey: unseal(domain.dkimPrivateKey) },
          })
          for (const r of info.accepted) await event(message, 'delivery', String(r), info.response)
          for (const r of info.rejected) await event(message, 'bounce', String(r), info.response)
        } catch (error) {
          const e = error as SmtpError
          if (e.responseCode && e.responseCode >= 500) for (const r of to) await event(message, 'bounce', r, e.message)
          else if (lastTry) for (const r of to) await event(message, 'failure', r, e.message)
          else retry = e
        } finally {
          transport.close()
        }
      }
      if (retry) throw retry
      const outcomes = await db.select({ type: emailEvents.type }).from(emailEvents).where(eq(emailEvents.messageId, message.id))
      const status = outcomes.some((o) => o.type === 'delivery') ? 'sent' : outcomes.every((o) => o.type === 'bounce') ? 'bounced' : 'failed'
      await db.update(emailMessages).set({ status, sentAt: new Date() }).where(eq(emailMessages.id, message.id))
      return { done: true }
    },
  }
}
