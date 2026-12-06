import { afterAll, describe, expect, test } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { httpApp, issueCertificate } from '@cloudhatch/feature-exposure'
import { runOne } from '@cloudhatch/jobs'
import { configureSites, siteJobs, sitesFeature, sites } from '..'
import { liveEdge, startLiveEdge, until } from './live-edge'

// Sites served for real through HAProxy and SeaweedFS (see live-edge.ts for what it needs), in one file
// since they share the edge's ports: the documents, the cache and purge, and, with Pebble (Let's Encrypt's
// test CA; CLOUDHATCH_PEBBLE_DIR holds `pebble`, `pebble-challtestsrv` and its test `cert.pem` and `key.pem`),
// HTTPS with a certificate issued through the HTTP-01 challenge the edge passes to the control plane.
// Pebble resolves every name to 127.0.0.1. Skipped without them.
const pebbleDir = process.env.CLOUDHATCH_PEBBLE_DIR
const withPebble = liveEdge && Boolean(pebbleDir && existsSync(join(pebbleDir, 'pebble')))
const edge = liveEdge ? startLiveEdge({ httpPort: 18_190, httpsPort: 18_191 }) : undefined

describe.skipIf(!liveEdge)(
  'a site through HAProxy and SeaweedFS (set CLOUDHATCH_TEST_SEAWEEDFS=1, CLOUDHATCH_SEAWEEDFS_BIN and CLOUDHATCH_HAPROXY_BIN)',
  () => {
    const { apply, get, publicBucket } = edge ?? ({} as NonNullable<typeof edge>) // skipIf still runs this body

    test('serves index, SPA and error documents from the bucket, caches, and a purge empties the cache', { timeout: 120_000 }, async () => {
      const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
      const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
      const { bucket, objects } = await publicBucket(project!.id, {
        'web/index.html': 'HOME',
        'web/docs/index.html': 'DOCS',
        'web/app.js': 'v1',
        'web/404.html': 'NOT FOUND',
      })

      const site = { projectId: project!.id, bucketId: bucket.id, prefix: 'web/', verifyToken: 'x', verifiedAt: new Date(), status: 'available' as const }
      await db.insert(sites).values([
        { ...site, hostname: 'www.example.com', errorDocument: '404.html' },
        { ...site, hostname: 'app.example.com', spa: true },
      ])
      await apply()

      expect(await (await get('www.example.com', '/')).text()).toBe('HOME')
      expect(await (await get('www.example.com', '/docs/')).text()).toBe('DOCS')
      const missing = await get('www.example.com', '/nope.html')
      expect([missing.status, missing.headers.get('location')]).toEqual([302, '/404.html'])
      expect(await (await get('www.example.com', '/404.html')).text()).toBe('NOT FOUND')
      expect(await (await get('app.example.com', '/some/route')).text()).toBe('HOME')
      expect(await (await get('app.example.com', '/app.js')).text()).toBe('v1')
      expect((await get('other.example.com', '/')).status).toBe(301) // not a site: off to HTTPS

      // The cache keeps serving v1 after the object changes, until a purge moves the site to a new cache.
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v1')
      await objects.write('web/app.js', 'v2')
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v1')
      await db.update(sites).set({ cacheGeneration: 1 })
      await apply()
      expect(await (await get('www.example.com', '/app.js')).text()).toBe('v2')
    })
  },
)

if (withPebble)
  describe('a site over HTTPS with an ACME certificate (set CLOUDHATCH_PEBBLE_DIR and the live edge variables)', () => {
    const { dir, apply, get, publicBucket } = edge ?? ({} as NonNullable<typeof edge>)
    const spawn = (cmd: string[], extra: Record<string, string> = {}) =>
      Bun.spawn(cmd, { env: { ...process.env, ...extra }, stdout: 'ignore', stderr: 'ignore' })
    const dns = spawn([
      join(pebbleDir!, 'pebble-challtestsrv'),
      '-defaultIPv4',
      '127.0.0.1',
      '-defaultIPv6',
      '',
      '-dnsserver',
      '127.0.0.1:18053',
      '-management',
      '127.0.0.1:18055',
      '-http01',
      '',
      '-https01',
      '',
      '-tlsalpn01',
      '',
      '-doh',
      '',
    ])
    // The control plane's port, where the edge sends ACME challenges.
    const control = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => httpApp.handle(req) })
    Object.assign(env, { CLOUDHATCH_PORT: control.port })
    let pebble: ReturnType<typeof Bun.spawn> | undefined
    afterAll(() => {
      pebble?.kill()
      dns.kill()
      control.stop(true)
    })

    test('verify, get a certificate through the HTTP-01 challenge on the edge, serve HTTPS, redirect HTTP', { timeout: 120_000 }, async () => {
      const config = join(dir, 'pebble.json')
      await Bun.write(
        config,
        JSON.stringify({
          pebble: {
            listenAddress: '127.0.0.1:14000',
            managementListenAddress: '127.0.0.1:15000',
            certificate: join(pebbleDir!, 'cert.pem'),
            privateKey: join(pebbleDir!, 'key.pem'),
            httpPort: 18_190,
            tlsPort: 18_292,
            ocspResponderURL: '',
            externalAccountBindingRequired: false,
          },
        }),
      )
      pebble = spawn([join(pebbleDir!, 'pebble'), '-config', config, '-dnsserver', '127.0.0.1:18053'], { PEBBLE_VA_NOSLEEP: '1', PEBBLE_WFE_NONCEREJECT: '0' })
      // Pebble's own HTTPS uses its test certificate, which nothing trusts: this process only.
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
      await until(() => fetch('https://127.0.0.1:14000/dir').then((r) => r.ok), 'Pebble')

      const txt = new Map<string, string[][]>()
      configureSites({
        issueCertificate: (hostname) => issueCertificate(hostname, 'https://127.0.0.1:14000/dir'),
        ownsZone: async () => false,
        resolveTxt: async (name) => txt.get(name) ?? [],
      })
      const jobs = siteJobs({ applyHaproxy: apply })
      const [org] = await db.insert(orgs).values({ name: 'acme-tls' }).returning()
      const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
      const { bucket } = await publicBucket(project!.id, { 'index.html': 'HOME OVER TLS' })
      const call = async (method: string, path: string, body?: unknown) => {
        const res = await sitesFeature.handle(
          new Request(`http://localhost/v1/projects/${project!.id}/sites${path}`, {
            method,
            headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
          }),
        )
        return { status: res.status, body: await res.json() }
      }

      const site = (await call('POST', '', { hostname: 'secure.example.com', bucketId: bucket.id })).body
      txt.set(site.verification.name, [[site.verification.value]])
      expect((await call('POST', `/${site.id}/verify`)).body).toEqual({ verified: true })
      while (await runOne(jobs, 'test'));
      expect((await call('GET', `/${site.id}`)).body).toMatchObject({ status: 'available', certificateExpiresAt: expect.any(String) })

      // The certificate chains to Pebble's root, which curl is given; HTTP now redirects to HTTPS.
      await Bun.write(join(dir, 'root.pem'), await (await fetch('https://127.0.0.1:15000/roots/0')).text())
      const curl = Bun.spawnSync([
        'curl',
        '-sS',
        '--cacert',
        join(dir, 'root.pem'),
        '--resolve',
        `secure.example.com:18191:127.0.0.1`,
        `https://secure.example.com:18191/`,
      ])
      expect(curl.stderr.toString()).toBe('')
      expect(curl.stdout.toString()).toBe('HOME OVER TLS')
      const plain = await get('secure.example.com', '/')
      expect([plain.status, plain.headers.get('location')]).toEqual([301, 'https://secure.example.com/'])
    })
  })
