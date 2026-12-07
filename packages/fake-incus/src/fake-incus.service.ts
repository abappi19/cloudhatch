import { rmSync } from 'node:fs'
import { fakeNetworks } from './networks.service'
import { fakeInstanceSnapshots } from './instance-snapshots.service'
import { fakeStorage } from './storage.service'

// A fake Incus on a unix socket, for the tests and machines without Incus. It answers the calls
// @cloudhatch/incus makes the way Incus does (https://linuxcontainers.org/incus/docs/main/rest-api/), with
// the instances in memory. Operations finish at once; an unknown image fails its operation, as on Incus. The console log is a login prompt.
// A running instance has the address 10.0.0.<n>; `exec` answers what the `exec` option returns, with the files pushed in.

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
const SECUREBOOT = 'The image used by this instance is incompatible with secureboot. Please set security.secureboot=false on the instance'
const refusesSecureboot = (config: Record<string, string>) => config['image.requirements.secureboot'] === 'false' && config['security.secureboot'] !== 'false'
const RUNNING = { status: 'Running', status_code: 103 } as const
const STOPPED = { status: 'Stopped', status_code: 102 } as const

/** What a command run in the fake exits with and writes to stdout. */
export type FakeExec = (instance: string, command: string[], environment: Record<string, string>) => { return: number; stdout: string }

/**
 * Starts the fake on `socket`. `images` are the aliases it can create instances from, `pools` its storage
 * pools, `exec` what commands do (by default, exit 0 and write nothing).
 */
export function startFakeIncus(
  socket: string,
  {
    images = ['debian/12'],
    pools = ['default'],
    exec = () => ({ return: 0, stdout: '' }),
    drivers = 'lxc | qemu',
  }: { images?: string[]; pools?: string[]; exec?: FakeExec; drivers?: string } = {},
) {
  const instances = new Map<string, Instance>()
  const addresses = new Map<string, string>() // each instance's IPv4
  const files = new Map<string, string>() // files pushed into instances, by `<instance>:<path>`
  const outputs = new Map<string, string>() // recorded exec output, by log file name
  const operations = new Map<string, Operation>()
  const network = fakeNetworks()
  const storage = fakeStorage(instances, pools)
  const instanceSnapshots = fakeInstanceSnapshots()
  const address = `${socket.split('/').pop()}:8443` // the cluster address a join token carries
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

  const projects = new Map<string, unknown>([['default', { name: 'default' }]])

  async function handle(req: Request) {
    const url = new URL(req.url)
    const project = url.searchParams.get('project') ?? 'default'
    const parts = url.pathname.split('/').slice(2).map(decodeURIComponent) // after /1.0
    const [area, id, sub] = parts
    const body =
      req.method === 'GET' || req.method === 'DELETE' ? undefined : req.headers.get('content-type')?.includes('json') ? await req.json() : await req.text()

    if (req.method === 'GET' && parts.length === 0)
      return sync({
        api_version: '1.0',
        auth: 'trusted',
        environment: { server_version: '6.0-fake', architectures: ['x86_64'], driver: drivers },
      })
    if (area === 'operations' && id && operations.has(id)) return sync(operations.get(id))
    // Projects: made and read back; the fake doesn't refuse a call naming one that doesn't exist.
    if (area === 'projects') {
      if (req.method === 'POST') return projects.has(body.name) ? error(409, 'Project already exists') : (projects.set(body.name, body), sync(null))
      return id && projects.has(id) ? sync(projects.get(id)) : error(404, 'Project not found')
    }
    if (area === 'cluster' && id === 'members' && !sub && req.method === 'POST') {
      const expiresAt = new Date(Date.now() + 3 * 3600_000).toISOString()
      return operation(`/1.0/cluster/members/${body.server_name}`, '', {
        serverName: body.server_name,
        secret: 'fake-secret',
        fingerprint: 'fake-fingerprint',
        addresses: [address],
        expiresAt,
      })
    }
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
      // An uploaded image tarball, named by its SHA-256 as Incus names images.
      if (req.method === 'POST' && typeof body === 'string') {
        const fingerprint = new Bun.CryptoHasher('sha256').update(body).digest('hex')
        published.set(fingerprint, { fingerprint, source: 'upload' })
        return operation(`/1.0/images/${fingerprint}`, '', { fingerprint })
      }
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
        // As Incus does, a VM from an Alpine image records that it needs secureboot off, and won't start without it.
        const config = {
          ...(body.type === 'virtual-machine' && body.source?.alias?.startsWith('alpine/') ? { 'image.requirements.secureboot': 'false' } : {}),
          ...body.config,
        }
        const blocked = refusesSecureboot(config)
        instances.set(body.name, {
          name: body.name,
          type: body.type ?? 'container',
          ...(body.start && !blocked ? RUNNING : STOPPED),
          architecture: 'x86_64',
          config,
          devices: body.devices ?? {},
          profiles: body.profiles ?? ['default'],
          project,
          location: url.searchParams.get('target') ?? 'none', // the cluster member it was made on
          created_at: new Date().toISOString(),
        })
        // An address in the network its eth0 names (`ipv4.address` is the gateway, such as 10.1.2.1/24), else 10.0.0.x.
        const net = network.networks.get(body.devices?.eth0?.network)?.config as Record<string, string> | undefined
        const gateway = net?.['ipv4.address'] ?? '10.0.0.1/24'
        addresses.set(body.name, `${gateway.split('.').slice(0, 3).join('.')}.${addresses.size + 2}`)
        return operation(path, body.start && blocked ? SECUREBOOT : '')
      }
    }
    const instance = id ? instances.get(id) : undefined
    if (!instance || instance.project !== project) return error(404, 'Instance not found')
    const path = `/1.0/instances/${instance.name}`
    if (!sub && req.method === 'GET') return sync(instance)
    const snapshotAnswer = instanceSnapshots.handle(
      req.method,
      instance,
      sub,
      parts[3],
      body,
      (code, metadata) => (code < 300 ? sync(metadata) : error(code, String(metadata ?? 'Not allowed'))),
      operation,
    )
    if (snapshotAnswer) return snapshotAnswer
    if (!sub && req.method === 'DELETE') {
      if (instance.status === 'Running') return operation(path, 'Instance is running')
      instances.delete(instance.name)
      addresses.delete(instance.name)
      return operation(path)
    }
    // A move to another cluster member: a stopped instance, or a running VM live.
    if (!sub && req.method === 'POST' && body.migration) {
      if (instance.status === 'Running' && !body.live) return operation(path, 'Instance must be stopped to be moved')
      if (body.live && instance.type !== 'virtual-machine') return operation(path, 'Live migration needs a VM')
      instance.location = url.searchParams.get('target') ?? instance.location
      return operation(path)
    }
    // Real Incus refuses a custom volume's disk device on a container unless it says where to mount it.
    const unmounted = Object.values(body?.devices ?? {}).some((d: any) => d?.type === 'disk' && d.source && !d.path && instance.type === 'container')
    if (!sub && (req.method === 'PATCH' || req.method === 'PUT') && unmounted) return operation(path, 'Missing mandatory "path" option for disk device')
    // And only a VM takes a block volume.
    const block = Object.values(body?.devices ?? {}).some(
      (d: any) =>
        d?.type === 'disk' && instance.type === 'container' && storage.volumes.get(`${instance.project}/${d.pool}/${d.source}`)?.content_type === 'block',
    )
    if (!sub && (req.method === 'PATCH' || req.method === 'PUT') && block) return operation(path, 'Block volumes can only be attached to virtual machines')
    if (!sub && req.method === 'PATCH') {
      Object.assign(instance.config, body.config)
      for (const [device, keys] of Object.entries(body.devices ?? {}))
        instance.devices[device] = { ...(instance.devices[device] as object), ...(keys as object) }
      return operation(path)
    }
    if (sub === 'state' && req.method === 'GET') {
      const running = instance.status === 'Running'
      const addresses_ = running ? [{ family: 'inet', address: addresses.get(instance.name), netmask: '24', scope: 'global' }] : []
      if (!running) return sync({ status: instance.status, network: null })
      return sync({
        status: instance.status,
        cpu: { usage: 1_500_000_000 },
        memory: { usage: 256 * 1024 ** 2 },
        disk: { root: { usage: 2 * 1024 ** 3 } },
        network: { eth0: { addresses: addresses_, counters: { bytes_received: 4096, bytes_sent: 2048 } } },
      })
    }
    if (sub === 'files' && req.method === 'GET') {
      const content = files.get(`${instance.name}:${url.searchParams.get('path')}`)
      return content === undefined ? error(404, 'Not found') : new Response(content, { headers: { 'content-type': 'application/octet-stream' } })
    }
    if (sub === 'files' && req.method === 'POST') {
      files.set(`${instance.name}:${url.searchParams.get('path')}`, body)
      return sync(null)
    }
    if (sub === 'exec' && req.method === 'POST') {
      if (instance.status !== 'Running') return error(400, 'Instance is not running')
      const result = exec(instance.name, body.command, body.environment ?? {})
      const log = `exec_${crypto.randomUUID()}`
      outputs.set(`${log}.stdout`, result.stdout)
      outputs.set(`${log}.stderr`, '')
      return operation(path, '', { return: result.return, output: { '1': `${path}/logs/${log}.stdout`, '2': `${path}/logs/${log}.stderr` } })
    }
    if (sub === 'logs' && req.method === 'GET' && outputs.has(parts[3]!))
      return new Response(outputs.get(parts[3]!), { headers: { 'content-type': 'application/octet-stream' } })
    if (sub === 'console' && req.method === 'GET') return new Response(`${instance.name} login: `, { headers: { 'content-type': 'application/octet-stream' } })
    if (!sub && req.method === 'PUT') {
      Object.assign(instance, { config: body.config ?? {}, devices: body.devices ?? {}, profiles: body.profiles ?? instance.profiles })
      return operation(path)
    }
    if (sub === 'state' && req.method === 'PUT') {
      if (body.action !== 'stop' && refusesSecureboot(instance.config)) return operation(path, SECUREBOOT)
      Object.assign(instance, body.action === 'stop' ? STOPPED : RUNNING)
      return operation(path)
    }
    return error(404, 'Not found')
  }

  rmSync(socket, { force: true })
  // /1.0/events: a websocket that gets whatever `emit` sends.
  const listeners = new Set<Bun.ServerWebSocket<unknown>>()
  const server = Bun.serve({
    unix: socket,
    fetch: (req, srv) => (new URL(req.url).pathname === '/1.0/events' && srv.upgrade(req) ? undefined : handle(req)),
    websocket: { open: (ws) => void listeners.add(ws), close: (ws) => void listeners.delete(ws), message() {} },
  })
  return {
    instances,
    /** The projects made through /1.0/projects, with their config. */
    projects,
    /** Images made from instances, by fingerprint. */
    images: published,
    /** Networks, ACLs, and forwards and load balancers by `<network>/forwards` or `<network>/load-balancers`. */
    networks: network.networks,
    acls: network.acls,
    /** Custom volumes by `<project>/<pool>/<name>`, each with its snapshots. */
    volumes: storage.volumes,
    networkChildren: network.children,
    /** Files pushed into instances, by `<instance>:<path>`. */
    files,
    /** Sends an event to everyone listening on /1.0/events, as Incus would. */
    emit: (event: unknown) => {
      for (const ws of listeners) ws.send(JSON.stringify(event))
    },
    /** How many are listening on /1.0/events. */
    eventListeners: () => listeners.size,
    stop: async () => {
      await server.stop(true)
      rmSync(socket, { force: true })
    },
  }
}
