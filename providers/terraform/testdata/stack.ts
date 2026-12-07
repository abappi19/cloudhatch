// Starts the real `cloudhatch serve` (API, worker and this machine's agent) on a fresh database, with a
// fake Incus, for the provider's acceptance tests. Runs the first-run setup, makes an API token, and
// prints {"endpoint","token","project"} as one line; stops everything when its stdin closes.
// The same steps as apps/e2e's stack helper, which needs Vitest to run.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// oxlint-disable-next-line no-restricted-imports -- providers/ is outside the Bun workspaces, so a package resolves only by its path
import { startFakeIncus } from '../../../packages/fake-incus/src/fake-incus.service'

const MAIN = new URL('../../../apps/cloudhatch/src/main.ts', import.meta.url).pathname
const freePort = () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response() })
  const { port } = server
  server.stop(true)
  return port!
}
async function until<T>(check: () => Promise<T> | T, what: string, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await Bun.sleep(100)) {
    const value = await check()
    if (value) return value
  }
  throw new Error(`Timed out waiting for ${what}`)
}

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-tf-'))
const socket = join(dir, 'incus.sock')
const incus = startFakeIncus(socket, { images: ['debian/12/cloud', 'ubuntu/24.04/cloud'] })
const port = freePort()
const proc = Bun.spawn(['bun', MAIN, 'serve'], {
  env: {
    ...process.env,
    CLOUDHATCH_DB: join(dir, 'cloudhatch.db'),
    CLOUDHATCH_PORT: String(port),
    CLOUDHATCH_HTTPS_PORT: String(freePort()),
    CLOUDHATCH_HTTP_PORT: String(freePort()),
    CLOUDHATCH_INCUS_SOCKET: socket,
    CLOUDHATCH_BACKUP_DIR: join(dir, 'backups'),
  },
  stdout: 'pipe',
  stderr: 'pipe',
})
let output = ''
for (const stream of [proc.stdout, proc.stderr])
  (async () => {
    for await (const chunk of stream) output += new TextDecoder().decode(chunk)
  })().catch(() => {})
let stopping = false
// cloudhatch serve stopping before the tests are done is a failure worth seeing in full.
proc.exited.then((code) => stopping || console.error(`cloudhatch serve exited with ${code}:\n${output}`))
const stop = async () => {
  stopping = true
  proc.kill()
  await proc.exited
  await incus.stop()
  rmSync(dir, { recursive: true, force: true })
  process.exit(0)
}

try {
  const endpoint = `http://localhost:${port}`
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(endpoint + path, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { res, body: (await res.json().catch(() => null)) as any } // oxlint-disable-line no-explicit-any
  }
  const setupToken = await until(() => {
    if (proc.exitCode !== null) throw new Error(`cloudhatch serve exited with ${proc.exitCode}:\n${output}`)
    return output.match(/setup token:\s+(\S+)/)?.[1]
  }, 'the setup token')
  const admin = { username: 'admin', password: 'a-long-enough-password' }
  const setup = await call('POST', '/v1/setup', { token: setupToken, admin, clusterName: 'tf', roles: ['control', 'compute'] })
  const cookie = setup.res.headers.get('set-cookie')!.split(';')[0]!
  const { token } = (await call('POST', '/v1/iam/tokens', { name: 'terraform' }, { cookie, origin: endpoint })).body
  await until(
    async () => (await call('GET', '/v1/nodes', undefined, { authorization: `Bearer ${token}` })).body?.some?.((n: { status: string }) => n.status === 'ready'),
    'the node',
  )
  console.log(JSON.stringify({ endpoint, token, project: setup.body.project.id }))
} catch (error) {
  console.error((error as Error).message, output)
  await stop()
}
await Bun.stdin.text() // until the test closes stdin
await stop()
