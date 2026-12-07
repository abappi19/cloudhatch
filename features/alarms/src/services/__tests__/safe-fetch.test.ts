import { afterAll, expect, test } from 'vitest'
import { safeFetch } from '../safe-fetch.service'

// A local server stands in for a public one: these tests let 127.0.0.1 through and refuse the rest as usual.
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/to-private') return Response.redirect('http://10.0.0.1/', 302)
    if (url.pathname === '/to-ok') return Response.redirect(`http://hook.test:${server.port}/ok`, 307)
    if (url.pathname === '/big') return new Response('x'.repeat(2000))
    if (url.pathname === '/slow') return Bun.sleep(1000).then(() => new Response('late'))
    return new Response(`${req.method} ${req.headers.get('host')} ${await req.text()}`)
  },
})
afterAll(() => server.stop(true))

const names: Record<string, string[]> = { 'hook.test': ['127.0.0.1'], 'inside.test': ['93.184.215.14', '10.0.0.7'] }
const options = { resolve: async (host: string) => names[host] ?? [], isBlocked: (ip: string) => ip !== '127.0.0.1' && ip !== '93.184.215.14' }
const call = (url: string, extra = {}) => safeFetch(url, { method: 'POST', body: 'hi' }, { ...options, ...extra })

test('calls the checked address, keeping the name as Host', async () => {
  expect(await call(`http://hook.test:${server.port}/ok`)).toEqual({ status: 200, ok: true, text: `POST hook.test:${server.port} hi` })
})

test('follows a redirect to an allowed address, keeping the method on 307', async () => {
  expect((await call(`http://127.0.0.1:${server.port}/to-ok`)).text).toBe(`POST hook.test:${server.port} hi`)
})

test('refuses private and reserved addresses, by literal, by name and by redirect', async () => {
  for (const url of [
    'http://10.0.0.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://inside.test/',
    'http://nowhere.test/',
  ])
    await expect(call(url)).rejects.toThrow(/private or reserved|does not resolve/)
  await expect(call(`http://127.0.0.1:${server.port}/to-private`)).rejects.toThrow('10.0.0.1')
})

test('refuses the real loopback with the default checks', async () => {
  await expect(safeFetch(`http://127.0.0.1:${server.port}/ok`)).rejects.toThrow('private or reserved')
  await expect(safeFetch('http://localhost/')).rejects.toThrow('private or reserved')
})

test('refuses other schemes, large bodies and slow answers', async () => {
  await expect(call('file:///etc/passwd')).rejects.toThrow('Only http and https')
  await expect(call(`http://127.0.0.1:${server.port}/big`, { maxBytes: 1000 })).rejects.toThrow('larger than 1000 bytes')
  await expect(call(`http://127.0.0.1:${server.port}/slow`, { timeoutMs: 100 })).rejects.toThrow()
})
