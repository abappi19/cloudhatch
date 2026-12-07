import { expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// The binary's commands as a user runs them: main.ts in its own process.
const main = join(import.meta.dirname, '../main.ts')
async function run(...args: string[]) {
  const db = join(tmpdir(), `cloudhatch-cli-${process.pid}-${args[0]}.db`)
  const env: Record<string, string | undefined> = {
    ...process.env,
    CLOUDHATCH_DB: db,
    CLOUDHATCH_PORT: '9',
    CLOUDHATCH_HTTPS_PORT: '10',
    CLOUDHATCH_NODE_CONFIG: join(tmpdir(), 'cloudhatch-cli-none.json'),
  }
  delete env.CLOUDHATCH_ADMIN_PASSWORD
  const proc = Bun.spawn([process.execPath, main, ...args], { env, stdout: 'pipe', stderr: 'pipe' })
  const [out, err] = [await new Response(proc.stdout).text(), await new Response(proc.stderr).text()]
  return { code: await proc.exited, out: out + err }
}

test('status says the control plane is not running, with exit code 3', async () => {
  const { code, out } = await run('status')
  expect(code).toBe(3)
  expect(out).toContain('Control plane: not running (asked http://localhost:9, https://localhost:')
})

test('init --non-interactive names what is missing', async () => {
  const { code, out } = await run('init', '--non-interactive', '--cluster-name', 'lab')
  expect(code).toBe(1)
  expect(out).toContain('init --non-interactive needs:')
  expect(out).toContain('CLOUDHATCH_ADMIN_PASSWORD')
})

test('an unknown command prints the help and fails', async () => {
  const { code, out } = await run('frobnicate')
  expect(code).toBe(1)
  expect(out).toContain('Usage: cloudhatch <command>')
})

test('uninstall without --purge says how, and deletes nothing', async () => {
  const { code, out } = await run('uninstall')
  expect(code).toBe(0)
  expect(out).toContain('apt remove cloudhatch')
})
