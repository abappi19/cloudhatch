import { afterEach, expect, test, vi } from 'vitest'
import { STEP_MS, totpCode } from '../utils/totp.util'
import { app, call, signedIn } from './fixtures'

afterEach(() => vi.useRealTimers())

test('signing in sets a secure HTTP-only cookie that signs the user in', async () => {
  const { user, username, password } = await signedIn()
  const res = await call('POST', '/v1/iam/sessions', { token: null, body: { username, password } })
  expect(res.status).toBe(200)
  expect(res.setCookie).toMatch(/HttpOnly/)
  expect(res.setCookie).not.toMatch(/Secure/) // plain HTTP, as on a LAN before cloudhatch is exposed
  const https = await app.handle(
    new Request('https://localhost/v1/iam/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }),
  )
  expect(https.headers.get('set-cookie')).toMatch(/Secure/)
  expect(res.setCookie).toMatch(/SameSite=Strict/)
  const cookie = res.setCookie!.match(/cloudhatch_session=([^;]+)/)![1]!
  const me = await call('GET', '/v1/iam/me', { token: null, cookie })
  expect(me.body.principal).toMatchObject({ kind: 'user', id: user.id, via: 'session' })
  expect(me.body.user.username).toBe(username)
  expect(JSON.stringify(me.body)).not.toMatch(/argon2/)
})

test('a wrong password or unknown user is refused, and five failures lock the address out', async () => {
  const { username, password } = await signedIn()
  expect((await call('POST', '/v1/iam/sessions', { token: null, body: { username: 'nobody', password } })).status).toBe(401)
  for (let i = 0; i < 5; i++) expect((await call('POST', '/v1/iam/sessions', { token: null, body: { username, password: 'wrong' } })).status).toBe(401)
  expect((await call('POST', '/v1/iam/sessions', { token: null, body: { username, password } })).status).toBe(429)
  vi.setSystemTime(Date.now() + 16 * 60 * 1000)
  expect((await call('POST', '/v1/iam/sessions', { token: null, body: { username, password } })).status).toBe(200)
})

test('a session stops working when it expires or the user signs out', async () => {
  const a = await signedIn()
  expect((await call('DELETE', '/v1/iam/sessions', { token: null, cookie: a.cookie })).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: null, cookie: a.cookie })).status).toBe(401)
  const b = await signedIn()
  vi.setSystemTime(Date.now() + 13 * 60 * 60 * 1000)
  expect((await call('GET', '/v1/iam/me', { token: null, cookie: b.cookie })).status).toBe(401)
})

test('with TOTP on, signing in needs a fresh code', async () => {
  // A code is good for one 30 s step; the clock stands still a second into one, so no call can cross into the next.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Math.floor(Date.now() / STEP_MS) * STEP_MS + 1000)
  const { username, password, cookie } = await signedIn()
  const { body } = await call('POST', '/v1/iam/totp', { token: null, cookie })
  expect(body.uri).toMatch(/^otpauth:\/\/totp\//)
  const code = (offset = 0) => totpCode(body.secret, Math.floor(Date.now() / STEP_MS) + offset)
  expect((await call('POST', '/v1/iam/totp/confirm', { token: null, cookie, body: { code: code() === '000000' ? '111111' : '000000' } })).status).toBe(400)
  expect((await call('POST', '/v1/iam/totp/confirm', { token: null, cookie, body: { code: code() } })).status).toBe(200)

  const signIn = (code?: string) => call('POST', '/v1/iam/sessions', { token: null, body: { username, password, code } })
  expect((await signIn()).body.totp).toBe(true)
  expect((await signIn(code())).status).toBe(401) // already used to confirm
  const next = code(1)
  expect((await signIn(next)).status).toBe(200)
  expect((await signIn(next)).status).toBe(401) // replayed
})

test('the admin token still works, and other paths need a credential', async () => {
  expect((await call('GET', '/v1/iam/me')).body.principal).toEqual({ kind: 'admin', id: 'admin' })
  expect((await call('GET', '/v1/iam/me', { token: null })).status).toBe(401)
  expect((await call('GET', '/v1/iam/me', { token: 'cht_made-up' })).status).toBe(401)
})

test('a cookie signs in a change only from this site (CSRF), and reads from anywhere', async () => {
  const { cookie } = await signedIn()
  const send = (method: string, origin?: string) =>
    app.handle(
      new Request('http://localhost/v1/iam/tokens', {
        method,
        headers: { cookie: `cloudhatch_session=${cookie}`, host: 'localhost', 'content-type': 'application/json', ...(origin ? { origin } : {}) },
        body: method === 'POST' ? JSON.stringify({ name: 'x' }) : undefined,
      }),
    )
  expect((await send('POST', 'https://evil.example')).status).toBe(401)
  expect((await send('POST')).status).toBe(401)
  expect((await send('POST', 'http://localhost')).status).toBe(201)
  expect((await send('GET')).status).toBe(200)

  const login = await app.handle(
    new Request('http://localhost/v1/iam/sessions', {
      method: 'POST',
      headers: { origin: 'https://evil.example', host: 'localhost', 'content-type': 'application/json' },
      body: '{"username":"a","password":"b"}',
    }),
  )
  expect(login.status).toBe(403)
})
