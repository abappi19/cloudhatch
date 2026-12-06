import { expect, test } from 'vitest'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyHaproxy, type Run } from '../services/haproxy.service'

const cert = (n: number) => `lb-0123456789abcdef${n}-443.pem`
const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-haproxy-'))
  const paths = { config: join(dir, 'haproxy.cfg'), certDir: join(dir, 'certs') }
  const commands: string[] = []
  const runner =
    (fail?: 'check' | 'reload'): Run =>
    (cmd) => {
      commands.push(cmd.join(' '))
      return { ok: !(fail === 'check' && cmd[0] === 'haproxy') && !(fail === 'reload' && cmd[0] === 'systemctl'), output: 'bad line 3' }
    }
  return { paths, commands, runner }
}

test('takes load balancer and site certificate names', () => {
  const { paths, runner } = setup()
  expect(applyHaproxy({ config: 'x', certificates: { [cert(1)]: 'A', 'site-0123456789abcdef0.pem': 'S' } }, { ...paths, run: runner() }).status).toBe(200)
})

test('writes the config and certificates, checks, then reloads', () => {
  const { paths, commands, runner } = setup()
  expect(applyHaproxy({ config: 'one', certificates: { [cert(1)]: 'A', [cert(2)]: 'B' } }, { ...paths, run: runner() }).status).toBe(200)
  expect(applyHaproxy({ config: 'two', certificates: { [cert(2)]: 'B2' } }, { ...paths, run: runner() }).status).toBe(200)
  expect(readFileSync(paths.config, 'utf8')).toBe('two')
  expect(readdirSync(paths.certDir)).toEqual([cert(2)])
  expect(readFileSync(join(paths.certDir, cert(2)), 'utf8')).toBe('B2')
  expect(commands).toEqual([`haproxy -c -f ${paths.config}`, 'systemctl reload haproxy', `haproxy -c -f ${paths.config}`, 'systemctl reload haproxy'])
})

test('a config that fails the check or the reload rolls back to the last good one', () => {
  const { paths, commands, runner } = setup()
  applyHaproxy({ config: 'good', certificates: { [cert(1)]: 'A' } }, { ...paths, run: runner() })
  commands.length = 0
  const failed = applyHaproxy({ config: 'bad', certificates: { [cert(2)]: 'B' } }, { ...paths, run: runner('check') })
  expect(failed).toMatchObject({ status: 500, body: { error: expect.stringContaining('check failed, so the last good config stays: bad line 3') } })
  expect(readFileSync(paths.config, 'utf8')).toBe('good')
  expect(readdirSync(paths.certDir)).toEqual([cert(1)])
  expect(commands).toEqual([`haproxy -c -f ${paths.config}`])

  commands.length = 0
  expect(applyHaproxy({ config: 'worse', certificates: {} }, { ...paths, run: runner('reload') }).status).toBe(500)
  expect(readFileSync(paths.config, 'utf8')).toBe('good')
  expect(commands).toEqual([`haproxy -c -f ${paths.config}`, 'systemctl reload haproxy', 'systemctl reload haproxy'])
})

test('refuses a body that is not config and certificates, or names a file outside the directory', () => {
  const { paths, runner } = setup()
  writeFileSync(join(paths.config), 'kept')
  for (const body of [
    undefined,
    { config: 1, certificates: {} },
    { config: 'x', certificates: { '../../etc/passwd': 'x' } },
    { config: 'x', certificates: { 'site-0123456789abcdef0/../x.pem': 'x' } },
  ])
    expect(applyHaproxy(body, { ...paths, run: runner() }).status).toBe(400)
  expect(readFileSync(paths.config, 'utf8')).toBe('kept')
})

test('without reload (CLOUDHATCH_HAPROXY_DIR) it only writes the files, and runs nothing', () => {
  const { paths, commands, runner } = setup()
  expect(applyHaproxy({ config: 'dev', certificates: { [cert(1)]: 'A' } }, { ...paths, reload: false, run: runner('check') }).status).toBe(200)
  expect(readFileSync(paths.config, 'utf8')).toBe('dev')
  expect(commands).toEqual([])
})
