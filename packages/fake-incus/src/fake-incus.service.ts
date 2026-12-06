import { rmSync } from 'node:fs'
import { fakeNetworks } from './networks.service'
import { fakeStorage } from './storage.service'

// A fake Incus on a unix socket, for the tests and machines without Incus. It answers the calls
// @cloudhatch/incus makes the way Incus does (https://linuxcontainers.org/incus/docs/main/rest-api/), with
// the instances in memory. Operations finish at once; an unknown image fails its operation, as on Incus. The console log is a login prompt.

type Instance = {
  name: string
  type: string
  status: 'Running' | 'Stopped'
  status_code: number
  architecture: string
  config: Record<string, string>
  devices: Record<string, unknown>
  profiles: string[]
  project: string
  location: string
  created_at: string
}
type Operation = {
  id: string
  class: 'task'
  status: 'Success' | 'Failure'
  status_code: number
  err: string
  resources: Record<string, string[]>
  metadata: Record<string, unknown> | null
}

const sync = (metadata: unknown) => Response.json({ type: 'sync', status: 'Success', status_code: 200, metadata })
const error = (code: number, message: string) => Response.json({ type: 'error', error: message, error_code: code }, { status: code })
const RUNNING = { status: 'Running', status_code: 103 } as const
const STOPPED = { status: 'Stopped', status_code: 102 } as const

/** Starts the fake on `socket`. `images` are the aliases it can create instances from, `pools` its storage pools. */
export function startFakeIncus(socket: string, { images = ['debian/12'], pools = ['default'] }: { images?: string[]; pools?: string[] } = {}) {
  const instances = new Map<string, Instance>()
  const operations = new Map<string, Operation>()
  const network = fakeNetworks()
  const storage = fakeStorage(instances, pools)
  const published = new Map<string, { fingerprint: string; source: string }>() // images made from instances, by fingerprint

  const operation = (resource: string, err = '', metadata: Record<string, unknown> | null = null) => {
    const op: Operation = {
      id: crypto.randomUUID(),
      class: 'task',
      status: err ? 'Failure' : 'Success',
      status_code: err ? 400 : 200,
      err,
      resources: { instances: [resource] },
      metadata,
    }
    operations.set(op.id, op)
    return Response.json({ type: 'async', status: 'Operation created', status_code: 100, operation: `/1.0/operations/${op.id}`, metadata: op }, { status: 202 })
  }

  async function handle(req: Request) {
    const url = new URL(req.url)
    const project = url.searchParams.get('project') ?? 'default'
    const parts = url.pathname.split('/').slice(2).map(decodeURIComponent) // after /1.0
    const [area, id, sub] = parts
    const body = req.method === 'GET' || req.method === 'DELETE' ? undefined : await req.json()

    if (req.method === 'GET' && parts.length === 0)
      return sync({ api_version: '1.0', auth: 'trusted', environment: { server_version: '6.0-fake', architectures: ['x86_64'] } })
    if (area === 'operations' && id && operations.has(id)) return sync(operations.get(id))
    const networkAnswer = network.handle(req.method, parts, body, (code, metadata) =>
      code < 300 ? sync(metadata) : error(code, String(metadata ?? 'Not allowed')),
    )
    if (networkAnswer) return networkAnswer
    const storageAnswer = storage.handle(
      req.method,
      parts,
      project,
      body,
      (code, metadata) => (code < 300 ? sync(metadata) : error(code, String(metadata ?? 'Not allowed'))),
      operation,
    )
    if (storageAnswer) return storageAnswer
    if (area === 'images') {
      if (req.method === 'POST') {
        const source = instances.get(body.source?.name)
        if (!source || source.project !== project) return error(404, 'Instance not found')
        if (source.status === 'Running') return operation(`/1.0/instances/${source.name}`, 'Instance is running')
        const fingerprint = new Bun.CryptoHasher('sha256').update(crypto.randomUUID()).digest('hex')
        published.set(fingerprint, { fingerprint, source: source.name })
        return operation(`/1.0/instances/${source.name}`, '', { fingerprint })
      }
      if (req.method === 'DELETE' && id && published.delete(id)) return operation(`/1.0/images/${id}`)
      return error(404, 'Image not found')
    }
    if (area !== 'instances') return error(404, 'Not found')

    if (!id) {
      if (req.method === 'GET') return sync([...instances.values()].filter((i) => i.project === project))
      if (req.method === 'POST') {
        if (instances.has(body.name)) return error(409, `Instance "${body.name}" already exists`)
        const path = `/1.0/instances/${body.name}`
        if (!images.includes(body.source?.alias) && !published.has(body.source?.fingerprint))
          return operation(path, 'Failed getting remote image info: Image not found')
        instances.set(body.name, {
          name: body.name,
          type: body.type ?? 'container',
          ...(body.start ? RUNNING : STOPPED),
          architecture: 'x86_64',
          config: body.config ?? {},
          devices: body.devices ?? {},
          profiles: body.profiles ?? ['default'],
          project,
          location: 'none',
          created_at: new Date().toISOString(),
        })
        return operation(path)
      }
    }
    const instance = id ? instances.get(id) : undefined
    if (!instance || instance.project !== project) return error(404, 'Instance not found')
    const path = `/1.0/instances/${instance.name}`
    if (!sub && req.method === 'GET') return sync(instance)
    if (!sub && req.method === 'DELETE') {
      if (instance.status === 'Running') return operation(path, 'Instance is running')
      instances.delete(instance.name)
      return operation(path)
    }
    if (!sub && req.method === 'PATCH') {
      Object.assign(instance.config, body.config)
      for (const [device, keys] of Object.entries(body.devices ?? {}))
        instance.devices[device] = { ...(instance.devices[device] as object), ...(keys as object) }
      return operation(path)
    }
    if (sub === 'console' && req.method === 'GET') return new Response(`${instance.name} login: `, { headers: { 'content-type': 'application/octet-stream' } })
    if (!sub && req.method === 'PUT') {
      Object.assign(instance, { config: body.config ?? {}, devices: body.devices ?? {}, profiles: body.profiles ?? instance.profiles })
      return operation(path)
    }
    if (sub === 'state' && req.method === 'PUT') {
      Object.assign(instance, body.action === 'stop' ? STOPPED : RUNNING)
      return operation(path)
    }
    return error(404, 'Not found')
  }

  rmSync(socket, { force: true })
  const server = Bun.serve({ unix: socket, fetch: handle })
  return {
    instances,
    /** Images made from instances, by fingerprint. */
    images: published,
    /** Networks, ACLs, and forwards and load balancers by `<network>/forwards` or `<network>/load-balancers`. */
    networks: network.networks,
    acls: network.acls,
    /** Custom volumes by `<project>/<pool>/<name>`, each with its snapshots. */
    volumes: storage.volumes,
    networkChildren: network.children,
    stop: async () => {
      await server.stop(true)
      rmSync(socket, { force: true })
    },
  }
}
