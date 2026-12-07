import { createHash, createHmac } from 'node:crypto'
import { expect, test } from 'vitest'
import { mysqlPasswordHash } from '../mysql-password.util'
import { scramVerifier } from '../scram.util'

// The exchange in RFC 7677 section 3: user `user`, password `pencil`.
const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64')
const nonce = 'rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0'
const authMessage = `n=user,r=rOprNGfwEbeRWgbNEkqO,r=${nonce},s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=${nonce}`

test("gives the keys that check RFC 7677's client proof and make its server signature", () => {
  const verifier = scramVerifier('pencil', salt)
  const [, params, keys] = verifier.split('$')
  expect(params).toBe('4096:W22ZaJ0SNY7soEsUEjb6gQ==')
  const [storedKey, serverKey] = keys!.split(':').map((k) => Buffer.from(k, 'base64'))

  const hmac = (key: Buffer) => createHmac('sha256', key).update(authMessage).digest()
  expect(hmac(serverKey!).toString('base64')).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=')
  const proof = Buffer.from('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=', 'base64')
  const clientKey = proof.map((byte, i) => byte ^ hmac(storedKey!)[i]!)
  expect(createHash('sha256').update(clientKey).digest().equals(storedKey!)).toBe(true)
})

test('a new verifier has a fresh salt and no quote to break out of SQL', () => {
  const [a, b] = [scramVerifier('x'), scramVerifier('x')]
  expect(a).not.toBe(b)
  expect(a).not.toContain("'")
})

test("MariaDB's native password hash", () => {
  // MySQL's documented PASSWORD('mypass').
  expect(mysqlPasswordHash('mypass')).toBe('*6C8989366EAF75BB670AD8EA7A7FC1176A95CEF4')
})
