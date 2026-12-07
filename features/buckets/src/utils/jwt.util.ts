import { createHmac } from 'node:crypto'

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** An HS256 JWT signed with `key`, good for `seconds`: what SeaweedFS's filer asks for on a write. */
export function filerJwt(key: string, seconds = 60, now = Date.now()) {
  const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ exp: Math.floor(now / 1000) + seconds })}`
  return `${body}.${createHmac('sha256', key).update(body).digest('base64url')}`
}
