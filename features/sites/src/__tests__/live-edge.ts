import { afterAll } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { bucketJobs, buckets } from '@cloudhatch/feature-buckets'
import { enqueue, runOne } from '@cloudhatch/jobs'
import { HAPROXY_CERT_DIR } from '@cloudhatch/protocol/haproxy'
import { SITES_HTTPS_BIND, sitesHaproxy } from '..'

// The edge for real, for the sites' live tests: SeaweedFS started by our run script, and HAProxy as this
// user on high ports with the sites' rendered config. Needs CLOUDHATCH_TEST_SEAWEEDFS=1,
// CLOUDHATCH_SEAWEEDFS_BIN (a `weed` binary) and CLOUDHATCH_HAPROXY_BIN (HAProxy 2.4 or later).
const RUN = new URL('../../../../vendor/seaweedfs/4.56/run.sh', import.meta.url).pathname
const weed = process.env.CLOUDHATCH_SEAWEEDFS_BIN
const haproxy = process.env.CLOUDHATCH_HAPROXY_BIN
export const liveEdge = process.env.CLOUDHATCH_TEST_SEAWEEDFS === '1' && Boolean(weed && existsSync(weed) && haproxy && existsSync(haproxy))

export const until = async (check: () => Promise<boolean>, what: string) => {
  for (let i = 0; i < 300; i++, await Bun.sleep(200)) if (await check().catch(() => false)) return
  throw new Error(`Timed out waiting for ${what}`)
}

/** Starts SeaweedFS, and gives `apply`, which (re)starts HAProxy with the sites' config on `httpPort` and `httpsPort`. */
export function startLiveEdge({ httpPort, httpsPort }: { httpPort: number; httpsPort: number }) {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-sites-'))
  const secret = () => crypto.randomUUID().replaceAll('-', '')
  const keys = {
    CLOUDHATCH_S3_ADMIN_KEY: `CHS3${secret().slice(0, 16).toUpperCase()}`,
    CLOUDHATCH_S3_ADMIN_SECRET: secret(),
    CLOUDHATCH_S3_FILER_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY: secret(),
  }
  const store = Bun.spawn(['sh', RUN], {
    env: { ...process.env, ...keys, CLOUDHATCH_SEAWEEDFS_BIN: weed, CLOUDHATCH_SEAWEEDFS_DIR: join(dir, 'weed') },
    stdout: 'ignore',
    stderr: 'ignore',
  })
  Object.assign(env, keys, { CLOUDHATCH_S3_URL: 'http://127.0.0.1:8333', CLOUDHATCH_S3_FILER_URL: 'http://127.0.0.1:8888' })
  let proxy: ReturnType<typeof Bun.spawn> | undefined
  afterAll(async () => {
    proxy?.kill()
    store.kill()
    await store.exited
    rmSync(dir, { recursive: true, force: true })
  }, 60_000) // SeaweedFS takes a while to stop

  const get = (host: string, path: string) => fetch(`http://127.0.0.1:${httpPort}${path}`, { headers: { host }, redirect: 'manual' })

  /** Writes the sites' config and certificates as the edge would, on the high ports, and (re)starts HAProxy: what an apply does. */
  async function apply() {
    proxy?.kill()
    await proxy?.exited
    const { config, certificates } = await sitesHaproxy()
    for (const [name, pem] of Object.entries(certificates)) await Bun.write(join(dir, name), pem)
    const file = join(dir, 'haproxy.cfg')
    const local = config
      .replace('bind :80', `bind 127.0.0.1:${httpPort}`)
      .replace(`bind ${SITES_HTTPS_BIND} accept-proxy`, `bind 127.0.0.1:${httpsPort}`) // no edge in front to send the PROXY header
      .replaceAll(HAPROXY_CERT_DIR, dir)
    await Bun.write(file, `defaults\n  timeout connect 5s\n  timeout client 30s\n  timeout server 30s\n\n${local}`)
    proxy = Bun.spawn([haproxy!, '-db', '-f', file], { stdout: 'ignore', stderr: 'ignore' })
    await until(() => get('any', '/').then(() => true), 'HAProxy')
  }

  /** A public bucket of the project, made through its job, holding `files` (key → content). */
  async function publicBucket(projectId: string, files: Record<string, string>) {
    await until(() => fetch(env.CLOUDHATCH_S3_URL).then(() => true), 'SeaweedFS')
    const [bucket] = await db
      .insert(buckets)
      .values({ projectId, name: `site-${Date.now()}`, public: true })
      .returning()
    await enqueue({ kind: 'bucket.create', resourceType: 'bucket', resourceId: bucket!.id, projectId, actor: 'test' })
    while (await runOne(bucketJobs, 'test'));
    const objects = new Bun.S3Client({
      endpoint: env.CLOUDHATCH_S3_URL,
      bucket: bucket!.name,
      region: 'us-east-1',
      accessKeyId: keys.CLOUDHATCH_S3_ADMIN_KEY,
      secretAccessKey: keys.CLOUDHATCH_S3_ADMIN_SECRET,
    })
    for (const [key, body] of Object.entries(files)) await objects.write(key, body)
    return { bucket: bucket!, objects }
  }

  return { dir, apply, get, publicBucket }
}
