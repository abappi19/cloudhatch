import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { configureManaged } from '..'
import { call, drain } from './fixtures'

// Queues and topics need a real NATS server: run with nats-server on the PATH (CI has it), skipped without.
const server = Bun.which('nats-server')

describe.skipIf(!server)('queues and topics on NATS JetStream', () => {
  let base = ''
  let stop = () => {}
  beforeAll(async () => {
    const { body: service } = await call('POST', '/managed-services', { name: 'events', engine: 'nats', version: '2', size: 'small', subnetId: 'subnet-1' })
    await drain()
    const { username, password } = (await call('GET', `/managed-services/${service.id}/credentials`)).body
    const port = 20_000 + (process.pid % 20_000)
    const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-nats-'))
    const nats = Bun.spawn([server!, '-js', '-sd', dir, '-a', '127.0.0.1', '-p', String(port), '--user', username, '--pass', password], { stderr: 'ignore' })
    for (let i = 0; i < 50 && !(await fetch(`http://127.0.0.1:${port}`).catch(() => undefined)); i++) await Bun.sleep(100)
    configureManaged({ reach: () => ({ host: '127.0.0.1', port }) })
    stop = () => {
      nats.kill()
      rmSync(dir, { recursive: true, force: true })
    }
    base = `/managed-services/${service.id}`
  })
  afterAll(() => stop())

  test('a queue hands each message to one receiver, and removes it once acknowledged', async () => {
    expect((await call('POST', `${base}/queues`, { name: 'orders', visibilityTimeoutSeconds: 3 })).status).toBe(201)
    expect((await call('POST', `${base}/queues`, { name: 'orders' })).status).toBe(409)
    await call('POST', `${base}/queues/orders/messages`, { body: 'one' })
    await call('POST', `${base}/queues/orders/messages`, { body: 'two' })
    const first = (await call('GET', `${base}/queues/orders/messages?max=1`)).body
    expect(first.map((m: { body: string }) => m.body)).toEqual(['one'])
    expect((await call('GET', `${base}/queues/orders/messages?max=10`)).body.map((m: { body: string }) => m.body)).toEqual(['two'])
    expect((await call('POST', `${base}/queues/orders/messages/ack`, { receipts: [first[0].receipt] })).status).toBe(204)
    await Bun.sleep(2500) // 'two' wasn't acknowledged: it comes back after its visibility timeout
    const again = (await call('GET', `${base}/queues/orders/messages?max=10&waitSeconds=1`)).body
    expect(again.map((m: { body: string; receiveCount: number }) => [m.body, m.receiveCount])).toEqual([['two', 2]])
    expect((await call('POST', `${base}/queues/orders/messages/ack`, { receipts: ['$JS.ACK.topic-x.1'] })).status).toBe(400)
    expect((await call('GET', `${base}/queues`)).body).toMatchObject([
      { name: 'orders', subject: 'queues.orders', visibilityTimeoutSeconds: 3, maxReceives: 5 },
    ])
    expect((await call('DELETE', `${base}/queues/orders`)).status).toBe(204)
    expect((await call('DELETE', `${base}/queues/orders`)).status).toBe(404)
  })

  test('a topic gives every subscription each message published after it subscribed', async () => {
    await call('POST', `${base}/topics`, { name: 'signups' })
    await call('POST', `${base}/topics/signups/messages`, { body: 'before' })
    for (const name of ['mail', 'crm']) expect((await call('POST', `${base}/topics/signups/subscriptions`, { name })).status).toBe(201)
    await call('POST', `${base}/topics/signups/messages`, { body: 'ada' })
    for (const name of ['mail', 'crm']) {
      const got = (await call('GET', `${base}/topics/signups/subscriptions/${name}/messages`)).body
      expect(got.map((m: { body: string }) => m.body)).toEqual(['ada'])
      expect((await call('POST', `${base}/topics/signups/subscriptions/${name}/messages/ack`, { receipts: [got[0].receipt] })).status).toBe(204)
    }
    expect((await call('GET', `${base}/topics/signups/subscriptions`)).body.map((s: { name: string }) => s.name).sort()).toEqual(['crm', 'mail'])
    expect((await call('DELETE', `${base}/topics/signups/subscriptions/crm`)).status).toBe(204)
    expect((await call('DELETE', `${base}/topics/signups`)).status).toBe(204)
  })
})

test('queues answer 400 on a service that is not NATS', async () => {
  const { body } = await call('POST', '/managed-services', { name: 'notnats', engine: 'valkey', version: '9', size: 'small', subnetId: 'subnet-1' })
  await drain()
  expect((await call('GET', `/managed-services/${body.id}/queues`)).status).toBe(400)
})
