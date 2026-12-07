import type { Credentials } from '../types/engine.type'

// Umami's HTTP API (https://umami.is/docs/api), as the framework and the analytics sites use it.

/** Signs in to the Umami at `base` and returns a client for its API. */
export async function umamiClient(base: string, { username, password }: Credentials, fetcher: typeof fetch = fetch) {
  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await fetcher(`${base}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Umami answered ${res.status} to ${method} ${path.split('?')[0]}`)
    return res.headers.get('content-type')?.includes('json') ? res.json() : undefined
  }
  const { token } = (await call('POST', '/api/auth/login', undefined, { username, password })) as { token: string }
  return {
    changePassword: (newPassword: string) => call('POST', '/api/me/password', token, { currentPassword: password, newPassword }),
    createWebsite: async (name: string, domain: string) => ((await call('POST', '/api/websites', token, { name, domain })) as { id: string }).id,
    deleteWebsite: (id: string) => call('DELETE', `/api/websites/${id}`, token),
    stats: (id: string, startAt: number, endAt: number) => call('GET', `/api/websites/${id}/stats?startAt=${startAt}&endAt=${endAt}`, token),
  }
}

/** A new Umami's admin is `admin` / `umami`: replace that password with the generated one. Safe to run twice. */
export async function setupUmami(base: string, credentials: Credentials, fetcher: typeof fetch = fetch) {
  const done = await umamiClient(base, credentials, fetcher).then(
    () => true,
    () => false,
  )
  if (done) return
  const first = await umamiClient(base, { username: credentials.username, password: 'umami' }, fetcher)
  await first.changePassword(credentials.password)
}
