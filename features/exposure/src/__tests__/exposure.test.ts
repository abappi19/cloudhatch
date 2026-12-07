import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { jobs } from '@cloudhatch/db/schema/jobs.schema'
import { httpApp } from '../index'
import { challenges } from '../services/acme.service'
import { renewIfDue } from '../services/jobs/certificate.job'
import { consoleDomain, saveExposure } from '../services/settings.service'
import { app, call, user } from './fixtures'

const certJobs = () => db.select().from(jobs).where(eq(jobs.kind, 'exposure.certificate'))

test('only a cluster admin changes the exposure, and a new domain queues one certificate job', async () => {
  const plain = await user(false)
  expect((await call('GET', '/v1/exposure', { token: plain.token })).status).toBe(403)
  expect((await call('POST', '/v1/exposure/certificate', { token: plain.token })).status).toBe(403)
  expect((await call('PUT', '/v1/exposure', { body: { domain: 'Not A Domain' } })).status).toBe(422)
  const put = await call('PUT', '/v1/exposure', { body: { domain: 'cloud.example.com', email: 'ops@example.com' } })
  expect(put.body).toMatchObject({ domain: 'cloud.example.com', public: false, certificateExpiresAt: null })
  expect(await certJobs()).toHaveLength(1)
  expect((await call('POST', '/v1/exposure/certificate')).status).toBe(202)
  expect(await certJobs()).toHaveLength(1) // already queued
})

test('renewal asks again only when the certificate is near its end', async () => {
  await db.update(jobs).set({ status: 'done' }).where(eq(jobs.kind, 'exposure.certificate'))
  const now = Date.now()
  await saveExposure({ domain: 'cloud.example.com', certificate: 'PEM', privateKey: 'sealed', certificateExpiresAt: new Date(now + 60 * 86_400_000) })
  expect(await renewIfDue(now)).toBeUndefined()
  expect(await renewIfDue(now + 31 * 86_400_000)).toBeDefined()
})

test('port 80 answers ACME challenges and sends everything else to HTTPS on the domain', async () => {
  challenges.set('tok123', 'tok123.thumbprint')
  const challenge = await httpApp.handle(new Request('http://cloud.example.com/.well-known/acme-challenge/tok123'))
  expect(await challenge.text()).toBe('tok123.thumbprint')
  expect((await httpApp.handle(new Request('http://cloud.example.com/.well-known/acme-challenge/nope'))).status).toBe(404)
  const redirect = await httpApp.handle(new Request('http://1.2.3.4/console/instances?page=2'))
  expect(redirect.status).toBe(308)
  expect(redirect.headers.get('location')).toBe('https://cloud.example.com/console/instances?page=2')
})

test('public mode refuses the admin token and makes cluster admins turn TOTP on first', async () => {
  expect((await call('PUT', '/v1/exposure', { body: { public: true } })).status).toBe(409) // the admin token has no TOTP
  const admin = await user()
  expect((await call('PUT', '/v1/exposure', { token: admin.token, body: { public: true } })).status).toBe(409)
  await saveExposure({ public: true }) // as an admin with TOTP would

  expect((await call('GET', '/v1/ping')).status).toBe(403)
  const blocked = await call('GET', '/v1/ping', { token: admin.token })
  expect(blocked.body.totp).toBe(true)
  expect((await call('GET', '/v1/iam/me', { token: admin.token })).status).toBe(200)
  expect((await call('POST', '/v1/iam/totp', { token: admin.token })).status).toBe(200)
  const plain = await user(false)
  expect((await call('GET', '/v1/ping', { token: plain.token })).status).toBe(200)
  await saveExposure({ public: false })
})

test('the API port answers challenges for any name being issued, without a token', async () => {
  challenges.set('site-token', 'site-token.thumbprint')
  const res = await app.handle(new Request('http://static.example.org/.well-known/acme-challenge/site-token'))
  expect(res.status).toBe(200)
  expect(await res.text()).toBe('site-token.thumbprint')
  expect((await app.handle(new Request('http://static.example.org/.well-known/acme-challenge/other'))).status).toBe(404)
  expect((await app.handle(new Request('http://static.example.org/v1/exposure'))).status).toBe(401)
})

test('without a domain, the certificate is for CLOUDHATCH_PUBLIC_URL when it names a host Let’s Encrypt can check', async () => {
  await saveExposure({ domain: null })
  expect(await consoleDomain('https://cloud.example.net')).toBe('cloud.example.net')
  expect(await consoleDomain('http://192.168.1.5:8080')).toBeUndefined()
  expect(await consoleDomain('http://localhost:8080')).toBeUndefined()
  expect(await consoleDomain(undefined)).toBeUndefined()
  await saveExposure({ domain: 'cloud.example.com' })
  expect(await consoleDomain('https://cloud.example.net')).toBe('cloud.example.com')
})
