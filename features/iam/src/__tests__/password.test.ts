import { expect, test } from 'vitest'
import { call, signedIn } from './fixtures'

const signIn = (username: string, password: string) => call('POST', '/v1/iam/sessions', { token: null, body: { username, password } })

test('a user changes their own password with the current one, and their other sessions end', async () => {
  const { username, password, cookie } = await signedIn()
  const other = (await signIn(username, password)).setCookie!.match(/cloudhatch_session=([^;]+)/)![1]!
  const change = (currentPassword: string) =>
    call('PUT', '/v1/iam/me/password', { token: null, cookie, body: { currentPassword, newPassword: 'a brand new password' } })

  expect((await change('wrong')).status).toBe(400)
  expect((await change(password)).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: null, cookie })).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: null, cookie: other })).status).toBe(401)
  expect((await signIn(username, password)).status).toBe(401)
  expect((await signIn(username, 'a brand new password')).status).toBe(200)
})

test("only a cluster admin resets another user's password, which ends all their sessions", async () => {
  const target = await signedIn()
  const plain = await signedIn()
  const reset = (as: { token?: null; cookie?: string }) =>
    call('PUT', `/v1/iam/users/${target.user.id}/password`, { ...as, body: { password: 'reset by the admin' } })

  expect((await reset({ token: null, cookie: plain.cookie })).status).toBe(403)
  expect((await reset({})).status).toBe(200)
  expect((await call('GET', '/v1/iam/me', { token: null, cookie: target.cookie })).status).toBe(401)
  expect((await signIn(target.username, 'reset by the admin')).status).toBe(200)
  expect((await call('PUT', '/v1/iam/users/usr-nope/password', { body: { password: 'reset by the admin' } })).status).toBe(404)
})
