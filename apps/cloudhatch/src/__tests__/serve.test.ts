import { afterAll, beforeAll, expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '@cloudhatch/api'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { setUp } from '@cloudhatch/feature-setup'
import { startLocalAgent } from '../services/serve.service'
import { startListeners } from './listeners'

// The control plane's own machine: after a setup that gives it the compute role, its agent connects.
const socket = join(tmpdir(), `cloudhatch-serve-test-${process.pid}.sock`)
const fake = startFakeIncus(socket)
let url = ''
let stopListeners = () => {}
beforeAll(async () => {
  app.listen(0)
  url = `http://localhost:${app.server!.port}`
  stopListeners = await startListeners()
})
// Not awaited: under Vitest the promise Bun's stop returns never settles, and the hook would time out.
afterAll(async () => {
  app.server?.stop(true)
  stopListeners()
  await fake.stop()
})

const admin = { authorization: 'Bearer test-admin-token' }
const nodes = async () => (await (await fetch(`${url}/v1/nodes`, { headers: admin })).json()) as { name: string; status: string; roles: string[] }[]

test("the control plane's machine runs its own agent once setup gives it the compute role", async () => {
  await setUp({ admin: { username: 'admin', password: 'a-long-enough-password' }, clusterName: 'home', roles: ['control', 'compute'] })
  const agent = await startLocalAgent('wss://localhost:19444', { socket, prepare: false })
  expect(agent).toBeDefined()
  for (let i = 0; i < 200 && !(await nodes()).some((n) => n.status === 'ready'); i++) await Bun.sleep(10)
  expect(await nodes()).toMatchObject([{ status: 'ready', roles: ['control', 'compute'] }])
  agent!.stop()
})
