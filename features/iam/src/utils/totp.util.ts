import { createHmac, timingSafeEqual } from 'node:crypto'

// RFC 6238 TOTP as authenticator apps use it: HMAC-SHA1, 6 digits, 30 s steps, the secret in base32.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const STEP_MS = 30_000

export const base32 = (bytes: Uint8Array) => {
  let bits = ''
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0')
  return (bits.match(/.{1,5}/g) ?? []).map((chunk) => ALPHABET[parseInt(chunk.padEnd(5, '0'), 2)]).join('')
}

const fromBase32 = (text: string) => {
  const bits = [...text.toUpperCase().replace(/=+$/, '')].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)))
}

/** The 6-digit code for one 30 s step. */
export const totpCode = (secret: string, step: number) => {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', fromBase32(secret)).update(counter).digest()
  const offset = mac[mac.length - 1]! & 0x0f
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * The step `code` is valid for, allowing one step of clock drift either way, or undefined. A step at or
 * before `lastStep` is refused, so a code can't be used twice.
 */
export const checkTotp = (secret: string, code: string, now: number, lastStep = -1) => {
  const current = Math.floor(now / STEP_MS)
  for (const step of [current - 1, current, current + 1]) {
    if (step <= lastStep) continue
    if (code.length === 6 && timingSafeEqual(Buffer.from(totpCode(secret, step)), Buffer.from(code))) return step
  }
  return undefined
}
