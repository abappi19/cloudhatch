import { afterAll, beforeAll, expect, test } from 'vitest'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from '@cloudhatch/api'
import { saveNodeConfig } from '../services/config.service'
import { joinCluster } from '../services/join.service'
import { status } from '../services/status.service'
import { AGENT_URL, startListeners } from './listeners'

let url = ''
beforeAll(() => {
  app.listen(0)
  url = `http://localhost:${app.server!.port}`
})
// Not awaited: under Vitest the promise Bun's stop returns never settles, and the hook would time out.
afterAll(() => {
  app.server?.stop(true)
})
const noConfig = join(tmpdir(), `cloudhatch-status-none-${process.pid}.json`)

test('a running control plane before setup', async () => {
  const result = await status([url], noConfig, () => undefined)
  expect(result.up).toBe(true)
  expect(result.lines.slice(0, 2)).toEqual([`Control plane at ${url}: running`, 'Setup: waiting for the first-run setup in the console'])
  expect(result.lines[2]).toMatch(/^Incus: /)
})

test('says when the DNS service is off because PowerDNS is not running', async () => {
  expect((await status([url], noConfig, () => 'stopped')).lines).toContain('DNS: not running, so the DNS service is off (journalctl -u pdns says why)')
  expect((await status([url], noConfig, () => 'running')).lines).toContain('DNS: running')
})

test('a control plane that is not running', async () => {
  const result = await status(['http://localhost:9'], noConfig, () => undefined)
  expect(result).toMatchObject({ up: false, lines: ['Control plane: not running (asked http://localhost:9)', expect.stringMatching(/^Incus: /)] })
})

test('a joined node reports whether its control plane answers, over the agent listener with its certificate', async () => {
  const stopListeners = await startListeners()
  const { token } = await (
    await app.handle(
      new Request('http://localhost/v1/nodes/join-tokens', {
        method: 'POST',
        headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
        body: '{}',
      }),
    )
  ).json()
  const config = join(tmpdir(), `cloudhatch-status-node-${process.pid}.json`)
  const joined = await joinCluster(token, 'node-status')
  saveNodeConfig(config, joined)
  expect((await status(['http://localhost:9'], config)).lines[0]).toBe(`Node ${joined.nodeId} of the control plane at ${AGENT_URL}: reachable`)
  stopListeners()
  rmSync(config)
})
