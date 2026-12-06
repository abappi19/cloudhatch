import { randomBytes } from 'node:crypto'

/** A new random secret: 32 bytes, base64url. */
export const newSecret = () => randomBytes(32).toString('base64url')

/** The SHA-256 of a token, hex: what the database keeps instead of the token. */
export const hashToken = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')
