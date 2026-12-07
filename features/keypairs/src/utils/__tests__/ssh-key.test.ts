import { expect, test } from 'vitest'
import { chmodSync } from 'node:fs'
import { generateKeyPair, parsePublicKey } from '../ssh-key.util'

// An Ed25519 key and the fingerprint `ssh-keygen -lf` prints for it.
const KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIN4v0+U2BcZDn8NXRm15BMV1B6/++insHvnPbJGXj0oX user@host'

test('reads a public key line and its fingerprint', () => {
  expect(parsePublicKey(KEY)).toEqual({
    type: 'ssh-ed25519',
    publicKey: KEY.replace(' user@host', ''),
    fingerprint: 'SHA256:2shEhjpzUqbogwZTBlrKF7QiV0/AHab06wZXzn/zpXw',
  })
})

test.each(['', 'ssh-ed25519', 'ssh-dss AAAAB3NzaC1kc3MAAACBAP', 'ssh-rsa AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkV', 'ssh-ed25519 not*base64'])('refuses %j', (line) => {
  expect(parsePublicKey(line)).toBeUndefined()
})

test.skipIf(!Bun.which('ssh-keygen'))('generates a pair ssh-keygen reads', async () => {
  const pair = generateKeyPair('web')
  expect(parsePublicKey(pair.publicKey)).toMatchObject({ fingerprint: pair.fingerprint })
  const file = `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-key-${process.pid}`
  await Bun.write(file, pair.privateKey)
  chmodSync(file, 0o600) // ssh-keygen refuses a key others can read
  const derived = Bun.spawnSync(['ssh-keygen', '-y', '-f', file]).stdout.toString().trim()
  await Bun.file(file).delete()
  expect(derived).toBe(`${pair.publicKey} web`)
})
