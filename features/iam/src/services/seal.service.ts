import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { db } from '@cloudhatch/db'

// The master key that seals secrets the control plane must read back (access key secrets, TOTP secrets):
// `master.key` beside the database, made on first use and readable by its owner only. Never in the
// database, so a copy of the database alone doesn't give the secrets away. An in-memory database (tests)
// gets a key for the process.
// ponytail: one key, no rotation; a key version is in each sealed value, so rotation can be added.
const loadKey = () => {
  const file = db.$client.filename
  if (file === ':memory:' || file === '') return randomBytes(32)
  const path = join(dirname(file), 'master.key')
  try {
    return readFileSync(path)
  } catch {
    writeFileSync(path, randomBytes(32), { mode: 0o600, flag: 'wx' })
    return readFileSync(path)
  }
}
const key = loadKey()

/** Encrypts `plain` with AES-256-GCM under the master key: `v1.<iv>.<tag>.<ciphertext>`, base64url. */
export const seal = (plain: string) => {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ['v1', iv, cipher.getAuthTag(), data].map((part) => (typeof part === 'string' ? part : part.toString('base64url'))).join('.')
}

/** The plain text `seal` sealed. Throws when it was changed or sealed under another key. */
export const unseal = (sealed: string) => {
  const [, iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key, iv!)
  decipher.setAuthTag(tag!)
  return Buffer.concat([decipher.update(data!), decipher.final()]).toString('utf8')
}
