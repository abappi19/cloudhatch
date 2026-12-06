import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'

const TYPES = ['ssh-ed25519', 'ssh-rsa', 'ecdsa-sha2-nistp256', 'ecdsa-sha2-nistp384', 'ecdsa-sha2-nistp521']

/** An SSH wire-format string: its length as 4 bytes, then the bytes. */
const str = (data: string | Uint8Array) => {
  const bytes = Buffer.from(data)
  const length = Buffer.alloc(4)
  length.writeUInt32BE(bytes.length)
  return Buffer.concat([length, bytes])
}

const fingerprint = (blob: Buffer) => `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`

/** Checks one OpenSSH public key line (`ssh-ed25519 AAAA… comment`). Returns its type, the key without the comment, and its fingerprint, or undefined. */
export function parsePublicKey(line: string) {
  const [type, data] = line.trim().split(/\s+/)
  if (!type || !data || !TYPES.includes(type) || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return undefined
  const blob = Buffer.from(data, 'base64')
  // The blob starts with its own type, which must match the line's.
  if (blob.length < 4 || blob.toString('latin1', 4, 4 + blob.readUInt32BE(0)) !== type) return undefined
  return { type, publicKey: `${type} ${data}`, fingerprint: fingerprint(blob) }
}

/** Makes an Ed25519 pair: the public key as an authorized_keys line and the private key in the OpenSSH format ssh reads. */
export function generateKeyPair(comment: string) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const pub = Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url')
  const seed = Buffer.from(privateKey.export({ format: 'jwk' }).d!, 'base64url')
  const blob = Buffer.concat([str('ssh-ed25519'), str(pub)])
  // The openssh-key-v1 layout (PROTOCOL.key in OpenSSH), unencrypted: a random check number twice, the key,
  // the comment, then padding 1, 2, 3 … to a multiple of 8.
  const check = randomBytes(4)
  const keys = Buffer.concat([check, check, str('ssh-ed25519'), str(pub), str(Buffer.concat([seed, pub])), str(comment)])
  const padded = Buffer.concat([keys, Buffer.from([1, 2, 3, 4, 5, 6, 7].slice(0, (8 - (keys.length % 8)) % 8))])
  const count = Buffer.alloc(4)
  count.writeUInt32BE(1)
  const body = Buffer.concat([Buffer.from('openssh-key-v1\0'), str('none'), str('none'), str(''), count, str(blob), str(padded)])
  return {
    type: 'ssh-ed25519',
    publicKey: `ssh-ed25519 ${blob.toString('base64')}`,
    fingerprint: fingerprint(blob),
    privateKey: `-----BEGIN OPENSSH PRIVATE KEY-----\n${body.toString('base64').replace(/.{70}/g, '$&\n')}\n-----END OPENSSH PRIVATE KEY-----\n`,
  }
}
