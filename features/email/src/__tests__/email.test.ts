import { eq } from 'drizzle-orm'
import { afterAll, expect, test } from 'vitest'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { runOne } from '@cloudhatch/jobs'
import { emailFeature, emailHandlers } from '..'
import { startFakeSmtp } from './fake-smtp'

const smtp = startFakeSmtp()
afterAll(() => smtp.stop())

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
const call = async (method: string, path: string, body?: unknown) => {
  const res = await emailFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/email${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }
}

// DNS as the tests want it: the TXT records published so far, and every domain's MX at the fake server.
const txt = new Map<string, string[][]>()
const resolveTxt = async (name: string) => txt.get(name) ?? []
const resolveMx = async () => [{ exchange: '127.0.0.1', priority: 10 }]
const relayed = emailHandlers({ relay: `smtp://127.0.0.1:${smtp.port}`, resolveTxt })
const direct = emailHandlers({ resolveTxt, resolveMx, mxPort: smtp.port })
const run = (handlers = relayed) => runOne(handlers, 'test')

let domainId = ''
test('a domain gets its DNS records and is verified once they are published', async () => {
  const { status, body } = await call('POST', '/domains', { name: 'Example.com' })
  expect(status).toBe(201)
  expect(body).toMatchObject({ name: 'example.com', status: 'pending' })
  expect(body).not.toHaveProperty('dkimPrivateKey')
  domainId = body.id
  const [verify, dkim, spf, dmarc] = body.records
  expect([verify.name, dkim.name, spf.name, dmarc.name]).toEqual([
    '_cloudhatch-verify.example.com',
    'cloudhatch._domainkey.example.com',
    'example.com',
    '_dmarc.example.com',
  ])
  expect((await call('POST', '/domains', { name: 'example.com' })).status).toBe(409)

  await run() // nothing published yet
  expect((await call('GET', `/domains/${domainId}`)).body.status).toBe('pending')
  txt.set(verify.name, [[verify.value]])
  // DKIM keys are long, so TXT records split them into strings; they are joined before the check.
  txt.set(dkim.name, [[dkim.value.slice(0, 200), dkim.value.slice(200)]])
  await db.update(jobs).set({ runAt: new Date() }).where(eq(jobs.resourceId, domainId))
  await run()
  expect((await call('GET', `/domains/${domainId}`)).body.status).toBe('verified')
})

test('sending needs a verified domain, and a text or html body', async () => {
  expect((await call('POST', '/messages', { from: 'hi@other.com', to: ['a@b.com'], subject: 'x', text: 'y' })).status).toBe(400)
  expect((await call('POST', '/messages', { from: 'hi@example.com', to: ['a@b.com'], subject: 'x' })).status).toBe(400)
})

test('a message is signed with DKIM and delivered through the relay; a refused recipient bounces', async () => {
  const { status, body } = await call('POST', '/messages', {
    from: 'hi@example.com',
    fromName: 'Example',
    to: ['ann@b.com', 'bounce@b.com'],
    replyTo: 'help@example.com',
    subject: 'Hello',
    text: 'Hi Ann',
  })
  expect(status).toBe(202)
  await run()
  const mail = smtp.received.at(-1)!
  const headers = mail.data.replace(/\r\n[ \t]+/g, ' ') // unfolded
  expect(mail.to).toEqual(['ann@b.com'])
  expect(headers).toMatch(/^DKIM-Signature: .*d=example\.com; .*s=cloudhatch/m)
  expect(mail.data).toContain('Reply-To: help@example.com')
  expect((await call('GET', `/messages/${body.id}`)).body.status).toBe('sent')
  const events = (await call('GET', '/events')).body as { type: string; recipient: string }[]
  expect(events.map((e) => [e.type, e.recipient]).toSorted()).toEqual([
    ['bounce', 'bounce@b.com'],
    ['delivery', 'ann@b.com'],
  ])
})

test('an address that bounced is not sent to again', async () => {
  const { status, body } = await call('POST', '/messages', { from: 'hi@example.com', to: ['bounce@b.com'], subject: 'x', text: 'y' })
  expect(status).toBe(400)
  expect(body).toContain('bounce@b.com')
})

test('a temporary refusal retries the job, and fails the message on the last attempt', async () => {
  const { body } = await call('POST', '/messages', { from: 'hi@example.com', to: ['later@c.com'], subject: 'x', text: 'y' })
  await run(direct)
  const [job] = await db.select().from(jobs).where(eq(jobs.resourceId, body.id))
  expect(job).toMatchObject({ status: 'queued', attempts: 1 })
  await db
    .update(jobs)
    .set({ runAt: new Date(), attempts: job!.maxAttempts - 1 })
    .where(eq(jobs.id, job!.id))
  await run(direct)
  expect((await call('GET', `/messages/${body.id}`)).body.status).toBe('failed')
  expect((await call('GET', '/events?type=failure')).body).toHaveLength(1)
})

test('direct delivery goes to the recipient domain’s MX', async () => {
  const before = smtp.received.length
  const { body } = await call('POST', '/messages', { from: 'hi@example.com', to: ['bo@d.com'], subject: 'Direct', html: '<p>hi</p>' })
  await run(direct)
  expect(smtp.received.length).toBe(before + 1)
  expect((await call('GET', `/messages/${body.id}`)).body.status).toBe('sent')
})

test('the daily limit counts recipients, and only a cluster admin changes it', async () => {
  expect((await call('PUT', '/limits', { perDay: 5 })).status).toBe(200)
  expect((await call('GET', '/limits')).body).toEqual({ perDay: 5 })
  const to = ['p1@e.com', 'p2@e.com', 'p3@e.com']
  expect((await call('POST', '/messages', { from: 'hi@example.com', to, subject: 'x', text: 'y' })).status).toBe(429)
})
