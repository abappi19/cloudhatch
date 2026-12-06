import { expect, test } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyOverlay, overlayInfo, type Run } from '../services/overlay.service'

const PRIVATE = `${'p'.repeat(43)}=`
const PUBLIC = `${'P'.repeat(43)}=`
const PEER = `${'Q'.repeat(43)}=`

const setup = (up: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-overlay-'))
  const paths = { keyFile: join(dir, 'wireguard.key'), confFile: join(dir, 'wg0.conf') }
  const commands: string[] = []
  const run: Run = (cmd) => {
    commands.push(cmd.join(' '))
    if (cmd[1] === 'genkey') return { ok: true, output: PRIVATE }
    if (cmd[1] === 'pubkey') return { ok: true, output: PUBLIC }
    if (cmd[0] === 'ip') return { ok: up, output: '' }
    return { ok: true, output: 'stripped' }
  }
  return { paths: { ...paths, run }, commands }
}

test('makes a key once and reports the public one', () => {
  const { paths, commands } = setup(false)
  expect(overlayInfo(paths)).toMatchObject({ status: 200, body: { publicKey: PUBLIC } })
  overlayInfo(paths)
  expect(commands.filter((c) => c === 'wg genkey')).toHaveLength(1)
  expect(readFileSync(paths.keyFile, 'utf8').trim()).toBe(PRIVATE)
})

test('keeps only the key when wg genkey warns beside it, and reads a key file saved with the warning in it', () => {
  const { paths } = setup(false)
  const warned = {
    ...paths,
    run: ((cmd) =>
      cmd[1] === 'genkey'
        ? { ok: true, output: `${PRIVATE}\nWarning: writing to world accessible file.\nConsider setting the umask to 077 and trying again.` }
        : paths.run(cmd)) as Run,
  }
  expect(overlayInfo(warned)).toMatchObject({ status: 200, body: { publicKey: PUBLIC } })
  expect(readFileSync(paths.keyFile, 'utf8')).toBe(`${PRIVATE}\n`)
  writeFileSync(paths.keyFile, `${PRIVATE}\nWarning: writing to world accessible file.\n`) // as saved before
  const piped: string[] = []
  overlayInfo({ ...paths, run: (cmd, input) => (piped.push(input ?? ''), paths.run(cmd)) })
  expect(piped).toEqual([`${PRIVATE}\n`])
})

test('writes wg0.conf, brings wg0 up the first time and syncs it after', () => {
  const config = {
    address: '100.96.0.2/16',
    peers: [{ publicKey: PEER, endpoint: '203.0.113.1:51820', allowedIps: ['100.96.0.1/32', '100.96.0.3/32'], keepalive: 25 }],
  }
  const first = setup(false)
  overlayInfo(first.paths)
  expect(applyOverlay(config, first.paths).status).toBe(200)
  expect(readFileSync(first.paths.confFile, 'utf8')).toBe(
    `[Interface]\nPrivateKey = ${PRIVATE}\nAddress = 100.96.0.2/16\nListenPort = 51820\n\n[Peer]\nPublicKey = ${PEER}\nAllowedIPs = 100.96.0.1/32, 100.96.0.3/32\nEndpoint = 203.0.113.1:51820\nPersistentKeepalive = 25\n`,
  )
  expect(first.commands).toContain(`wg-quick up ${first.paths.confFile}`)

  const again = setup(true)
  overlayInfo(again.paths)
  applyOverlay(config, again.paths)
  expect(again.commands.slice(-2)).toEqual([`wg-quick strip ${again.paths.confFile}`, 'wg syncconf wg0 /dev/stdin'])
})

test('refuses a config that could break out of a line, and one before the key exists', () => {
  const { paths } = setup(false)
  expect(applyOverlay({ address: '100.96.0.2/16', peers: [] }, paths).status).toBe(409)
  overlayInfo(paths)
  expect(applyOverlay({ address: '100.96.0.2/16\nPostUp = rm -rf /', peers: [] }, paths).status).toBe(400)
  expect(applyOverlay({ address: '100.96.0.2/16', peers: [{ publicKey: 'x', allowedIps: [] }] }, paths).status).toBe(400)
})

test('a node without wg answers with an error that says so, instead of throwing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-overlay-nowg-'))
  const info = overlayInfo({ keyFile: join(dir, 'k'), run: (cmd) => ({ ok: false, output: `${cmd[0]} is not installed on this node.` }) })
  expect(info).toMatchObject({ status: 500, body: { error: expect.stringContaining('wg is not installed on this node.') } })
})
