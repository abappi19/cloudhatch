import { env } from '@cloudhatch/core/consts/env'

// A stand-in for the node's object store in the tests: the S3 calls the buckets feature makes (path style,
// signatures not checked) and the filer's identity files, in memory, on one port.

type FakeBucket = { objects: Map<string, { body: Uint8Array<ArrayBuffer>; modified: Date }>; settings: Map<string, string> }

const s3Error = (status: number, code: string) =>
  new Response(`<Error><Code>${code}</Code></Error>`, { status, headers: { 'content-type': 'application/xml' } })

export function startFakeObjectStore() {
  const buckets = new Map<string, FakeBucket>()
  const filerJwts: string[] = []
  /** How many of the next requests to answer 503, as a store that is down. */
  const fake = { failNext: 0 }
  const identities = new Map<string, { name: string; credentials: { access_key: string; secret_key: string }[]; actions: string[] }>()

  async function handle(req: Request) {
    if (fake.failNext > 0) {
      fake.failNext--
      return s3Error(503, 'ServiceUnavailable')
    }
    const url = new URL(req.url)
    if (url.pathname.startsWith('/etc/iam/identities/')) {
      const name = decodeURIComponent(url.pathname.slice('/etc/iam/identities/'.length)).replace(/\.json$/, '')
      if (!req.headers.get('authorization')?.startsWith('Bearer ')) return new Response('missing jwt', { status: 401 })
      filerJwts.push(req.headers.get('authorization')!.slice('Bearer '.length))
      if (req.method === 'DELETE') return new Response(null, { status: identities.delete(name) ? 204 : 404 })
      const file = (await req.formData()).get('file') as Blob
      identities.set(name, JSON.parse(await file.text()))
      return Response.json({ name: `${name}.json` }, { status: 201 })
    }

    const [, name = '', ...rest] = url.pathname.split('/')
    const key = decodeURIComponent(rest.join('/'))
    const bucket = buckets.get(name)
    const setting = ['policy', 'cors', 'lifecycle'].find((s) => url.searchParams.has(s))
    if (!key && !setting && req.method === 'PUT') {
      if (bucket) return s3Error(409, 'BucketAlreadyOwnedByYou')
      buckets.set(name, { objects: new Map(), settings: new Map() })
      return new Response(null, { status: 200 })
    }
    if (!bucket) return s3Error(404, 'NoSuchBucket')
    if (setting) {
      if (req.method === 'PUT') bucket.settings.set(setting, await req.text())
      else if (req.method === 'DELETE') bucket.settings.delete(setting)
      else return bucket.settings.has(setting) ? new Response(bucket.settings.get(setting)) : s3Error(404, 'NoSuchConfiguration')
      return new Response(null, { status: 204 })
    }
    if (!key && req.method === 'DELETE') {
      if (bucket.objects.size) return s3Error(409, 'BucketNotEmpty')
      buckets.delete(name)
      return new Response(null, { status: 204 })
    }
    if (!key && req.method === 'GET') {
      const prefix = url.searchParams.get('prefix') ?? ''
      const max = Number(url.searchParams.get('max-keys') ?? 1000)
      const all = [...bucket.objects].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))
      const after = url.searchParams.get('continuation-token') ?? ''
      const page = all.filter(([k]) => k > after).slice(0, max)
      const truncated = all.filter(([k]) => k > after).length > page.length
      // With a delimiter, keys with one past the prefix fold into a common prefix (a "folder"), as on S3.
      const delimiter = url.searchParams.get('delimiter')
      const folded = (k: string) => (delimiter ? k.indexOf(delimiter, prefix.length) : -1)
      const folders = [...new Set(page.filter(([k]) => folded(k) >= 0).map(([k]) => k.slice(0, folded(k) + 1)))]
      const contents = page
        .filter(([k]) => folded(k) < 0)
        .map(
          ([k, o]) =>
            `<Contents><Key>${k}</Key><LastModified>${o.modified.toISOString()}</LastModified><ETag>"x"</ETag><Size>${o.body.length}</Size></Contents>`,
        )
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${name}</Name><Prefix>${prefix}</Prefix><KeyCount>${page.length}</KeyCount><MaxKeys>${max}</MaxKeys><IsTruncated>${truncated}</IsTruncated>${
          truncated ? `<NextContinuationToken>${page.at(-1)![0]}</NextContinuationToken>` : ''
        }${contents.join('')}${folders.map((f) => `<CommonPrefixes><Prefix>${f}</Prefix></CommonPrefixes>`).join('')}</ListBucketResult>`,
        { headers: { 'content-type': 'application/xml' } },
      )
    }
    if (req.method === 'PUT') {
      bucket.objects.set(key, { body: new Uint8Array(await req.arrayBuffer()), modified: new Date() })
      return new Response(null, { status: 200, headers: { etag: '"x"' } })
    }
    const object = bucket.objects.get(key)
    if (req.method === 'DELETE') {
      bucket.objects.delete(key)
      return new Response(null, { status: 204 })
    }
    if (!object) return s3Error(404, 'NoSuchKey')
    return new Response(object.body)
  }

  const server = Bun.serve({ port: 0, fetch: handle })
  const url = `http://127.0.0.1:${server.port}`
  // The environment was read when core loaded, before this port was known.
  Object.assign(env, {
    CLOUDHATCH_S3_URL: url,
    CLOUDHATCH_S3_PUBLIC_URL: url,
    CLOUDHATCH_S3_FILER_URL: url,
    CLOUDHATCH_S3_ADMIN_KEY: 'CONTROLKEY',
    CLOUDHATCH_S3_ADMIN_SECRET: 'control-secret',
    CLOUDHATCH_S3_FILER_JWT_KEY: 'filer-key',
  })
  return Object.assign(fake, { buckets, identities, filerJwts, url, stop: () => server.stop(true) })
}
