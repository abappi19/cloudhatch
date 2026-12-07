import { afterAll, describe, expect, test } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CERT_DIR } from '../../consts/haproxy.const'
import { type HaproxyTargetGroup, renderHaproxy } from '../haproxy.util'

// An L7 load balancer for real: HAProxy (CLOUDHATCH_HAPROXY_BIN, 2.4 or later) run as this user on a high
// port with the rendered config, in front of small HTTP servers as targets. Skipped without the binary.
const haproxy = process.env.CLOUDHATCH_HAPROXY_BIN
const enabled = Boolean(haproxy && existsSync(haproxy))
const PORT = 18_290

const until = async (check: () => Promise<boolean>, what: string) => {
  for (let i = 0; i < 150; i++, await Bun.sleep(200)) if (await check().catch(() => false)) return
  throw new Error(`Timed out waiting for ${what}`)
}
/** A target: answers its name, and `/health` with 200 until `failing` is set. */
const target = (name: string) => {
  const state = { failing: false }
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req) => (new URL(req.url).pathname === '/health' && state.failing ? new Response('down', { status: 503 }) : new Response(name)),
  })
  return Object.assign(state, { port: server.port!, stop: () => server.stop(true) })
}
const group = (id: string, ports: number[]): HaproxyTargetGroup => ({
  id,
  protocol: 'http',
  port: 0,
  healthCheck: { path: '/health', intervalSeconds: 1 },
  targets: ports.map((port) => ({ address: '127.0.0.1', port })),
})

describe.skipIf(!enabled)('an L7 load balancer on HAProxy (set CLOUDHATCH_HAPROXY_BIN to run)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-lb-'))
  const [a, b, api] = [target('a'), target('b'), target('api')]
  let proxy: ReturnType<typeof Bun.spawn> | undefined
  afterAll(() => {
    proxy?.kill()
    for (const t of [a, b, api]) t.stop()
    rmSync(dir, { recursive: true, force: true })
  })
  const run = async (args: string[]) => {
    const proc = Bun.spawn([haproxy!, ...args], { stdout: 'pipe', stderr: 'pipe' })
    return { code: await proc.exited, output: (await new Response(proc.stdout).text()) + (await new Response(proc.stderr).text()) }
  }
  const get = (path: string, host = 'www.example.com') => fetch(`http://127.0.0.1:${PORT}${path}`, { headers: { host } }).then((r) => r.text())

  test('round-robins across targets, routes a host and path rule, and drops a target that fails its health check', { timeout: 60_000 }, async () => {
    const { config } = renderHaproxy(
      [
        {
          id: 'lb-0123456789abcdef0',
          address: '127.0.0.1',
          listeners: [
            { protocol: 'http', port: PORT, targetGroupId: 'tg-web', rules: [{ host: 'api.example.com', pathPrefix: '/v2', targetGroupId: 'tg-api' }] },
          ],
          certificates: {},
        },
      ],
      [group('tg-web', [a.port, b.port]), group('tg-api', [api.port])],
    )
    const file = join(dir, 'haproxy.cfg')
    await Bun.write(file, config.replace('  log /dev/log local0\n', ''))
    expect((await run(['-c', '-f', file])).code).toBe(0)
    proxy = Bun.spawn([haproxy!, '-db', '-f', file], { stdout: 'ignore', stderr: 'ignore' })
    await until(() => get('/').then(() => true), 'HAProxy')

    const answers = [await get('/'), await get('/'), await get('/'), await get('/')]
    expect(answers.toSorted()).toEqual(['a', 'a', 'b', 'b'])
    expect(answers[0]).not.toBe(answers[1])
    expect(await get('/v2/users', 'api.example.com')).toBe('api')
    expect(await get('/v1/users', 'api.example.com')).not.toBe('api') // the path doesn't match: the default group
    expect(await get('/v2/users', 'www.example.com')).not.toBe('api') // nor does the host

    b.failing = true
    await until(async () => (await Promise.all([get('/'), get('/'), get('/'), get('/')])).every((x) => x === 'a'), 'the failing target to be dropped')
    b.failing = false
    await until(async () => new Set(await Promise.all([get('/'), get('/'), get('/'), get('/')])).size === 2, 'the target to come back')
  })

  test('an HTTPS listener with its certificate passes HAProxy’s config check', async () => {
    const key = join(dir, 'key.pem')
    const cert = join(dir, 'cert.pem')
    const made = Bun.spawnSync([
      'openssl',
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '1',
      '-subj',
      '/CN=lb.example.com',
    ])
    expect(made.exitCode).toBe(0)
    const pem = (await Bun.file(cert).text()) + (await Bun.file(key).text())
    const { config, certificates } = renderHaproxy(
      [
        {
          id: 'lb-0123456789abcdef0',
          address: '127.0.0.1',
          listeners: [{ protocol: 'https', port: PORT + 1, targetGroupId: 'tg-web' }],
          certificates: { [PORT + 1]: pem },
        },
      ],
      [group('tg-web', [a.port])],
    )
    for (const [name, content] of Object.entries(certificates)) await Bun.write(join(dir, name), content)
    const file = join(dir, 'https.cfg')
    await Bun.write(file, config.replace('  log /dev/log local0\n', '').replaceAll(CERT_DIR, dir))
    const check = await run(['-c', '-f', file])
    expect(check.output).toContain('Configuration file is valid')
  })
})
