import type { NetworkAcl, NetworkForward, NetworkLoadBalancer, NetworksPost, Network } from '../types/network.type'
import type { StorageVolume, StorageVolumePut, StorageVolumeSnapshot, StorageVolumesPost } from '../types/storage.type'
import type {
  Instance,
  InstanceExecPost,
  InstancePut,
  InstanceSnapshot,
  InstanceState,
  InstanceStatePut,
  InstancesPost,
  IncusResponse,
  Operation,
  Server,
} from '../types/incus.type'

/** An error Incus answered with, or an operation that ended without success. `code` is Incus's HTTP-style code. */
export class IncusError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message)
    this.name = 'IncusError'
  }
}

/**
 * Sends one request to Incus and returns its status and its body: parsed JSON, or the text of a raw answer
 * such as a console log, or with `stream` a raw answer as a stream (a file, exec output, an export). A
 * string, bytes or stream `body` is sent as it is (a file's content), anything else as JSON.
 */
export type IncusTransport = (method: string, path: string, body?: unknown, options?: { stream?: boolean }) => Promise<{ status: number; body: unknown }>

const isRaw = (body: unknown): body is string | Uint8Array | ReadableStream<Uint8Array> =>
  typeof body === 'string' || body instanceof Uint8Array || body instanceof ReadableStream

/** Talks to the Incus on this machine over its unix socket (`/var/lib/incus/unix.socket` on a node). */
export const unixTransport =
  (socket: string): IncusTransport =>
  async (method, path, body, options) => {
    const sent =
      body === undefined
        ? {}
        : isRaw(body)
          ? { headers: { 'content-type': 'application/octet-stream' }, body: body as BodyInit }
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    const res = await fetch(new URL(path, 'http://incus'), { method, unix: socket, ...sent })
    if (res.headers.get('content-type')?.includes('json')) return { status: res.status, body: await res.json() }
    return { status: res.status, body: options?.stream ? res.body : await res.text() }
  }

/**
 * A client for one Incus, in Incus project `project`, reached through `transport` (the local unix socket, or
 * a node's agent from the control plane) or `socket` as a shortcut for the unix one. With `target` (a cluster
 * member's name), every call is about that member: lists show its objects only, and creations land on it.
 * Calls that change something return their operation: wait on it with `operations.wait`, or, from a job
 * step, return `delayMs` and check it on the next run.
 */
export function incus({
  socket,
  transport = unixTransport(socket!),
  project = 'default',
  target,
}: {
  socket?: string
  transport?: IncusTransport
  project?: string
  target?: string
}) {
  const scoped = (path: string) => {
    const url = new URL(path, 'http://incus')
    if (!url.searchParams.has('project')) url.searchParams.set('project', project)
    if (target && !url.searchParams.has('target')) url.searchParams.set('target', target)
    return url.pathname + url.search
  }
  async function call<T>(method: string, path: string, body?: unknown): Promise<IncusResponse<T>> {
    const answer = (await transport(method, scoped(path), body)).body as IncusResponse<T>
    if (answer.type === 'error') throw new IncusError(answer.error, answer.error_code)
    return answer
  }
  const sync = async <T>(method: string, path: string, body?: unknown) => {
    const answer = await call<T>(method, path, body)
    if (answer.type !== 'sync') throw new IncusError(`Expected a sync answer to ${method} ${path}`, 500)
    return answer.metadata
  }
  const async_ = async (method: string, path: string, body?: unknown) => {
    const answer = await call<never>(method, path, body)
    if (answer.type !== 'async') throw new IncusError(`Expected an operation from ${method} ${path}`, 500)
    return answer.metadata
  }
  const name = (instance: string) => `/1.0/instances/${encodeURIComponent(instance)}`
  // A raw answer as a stream, held in memory nowhere on the way; an error is still Incus's JSON.
  const download = async (path: string) => {
    const { body } = await transport('GET', scoped(path), undefined, { stream: true })
    if (body instanceof ReadableStream) return body as ReadableStream<Uint8Array>
    const answer = body as IncusResponse<never>
    throw new IncusError(answer?.type === 'error' ? answer.error : `Expected a raw answer from GET ${path}`, answer?.type === 'error' ? answer.error_code : 500)
  }
  // A raw answer, such as a console log, is text; an error is still Incus's JSON.
  const text = async (path: string) => {
    const { body } = await transport('GET', scoped(path))
    if (typeof body === 'string') return body
    const answer = body as IncusResponse<never>
    throw new IncusError(answer.type === 'error' ? answer.error : `Expected text from GET ${path}`, answer.type === 'error' ? answer.error_code : 500)
  }
  // A collection Incus answers synchronously, keyed by name or, for forwards and load balancers, address.
  const collection = <T, Post = T>(base: string) => ({
    list: () => sync<T[]>('GET', `${base}?recursion=1`),
    get: (key: string) => sync<T>('GET', `${base}/${encodeURIComponent(key)}`),
    create: (body: Post) => sync<null>('POST', base, body),
    update: (key: string, body: Post) => sync<null>('PUT', `${base}/${encodeURIComponent(key)}`, body),
    delete: (key: string) => sync<null>('DELETE', `${base}/${encodeURIComponent(key)}`),
  })

  return {
    /**
     * A raw answer (a file, exec output, an image or backup export) as a stream that isn't held in memory on
     * the way, such as `/1.0/instances/<name>/files?path=…`. Uploads need nothing special: a stream given as
     * a body to any call is streamed too.
     */
    download,
    server: () => sync<Server>('GET', '/1.0'),
    instances: {
      list: () => sync<Instance[]>('GET', '/1.0/instances?recursion=1'),
      get: (instance: string) => sync<Instance>('GET', name(instance)),
      create: (instance: InstancesPost) => async_('POST', '/1.0/instances', instance),
      /** Replaces config, devices and profiles (PUT): what takes a device away, such as detaching a disk. */
      replace: (instance: string, put: InstancePut) => async_('PUT', name(instance), put),
      /** Its snapshots, taken and deleted by operations. */
      snapshots: (instance: string) => ({
        list: () => sync<InstanceSnapshot[]>('GET', `${name(instance)}/snapshots?recursion=1`),
        create: (snapshot: string) => async_('POST', `${name(instance)}/snapshots`, { name: snapshot, stateful: false }),
        delete: (snapshot: string) => async_('DELETE', `${name(instance)}/snapshots/${encodeURIComponent(snapshot)}`),
      }),
      /** Rolls the instance back to snapshot `snapshot`: its disk, config and devices. */
      restore: (instance: string, snapshot: string) => async_('PUT', name(instance), { restore: snapshot }),
      setState: (instance: string, state: InstanceStatePut) => async_('PUT', `${name(instance)}/state`, state),
      delete: (instance: string) => async_('DELETE', name(instance)),
      /**
       * Moves the instance to this client's `target` cluster member: a stopped one, or with `live` a running VM
       * (Incus refuses what its storage or config can't move live).
       */
      move: (instance: string, { live = false } = {}) => async_('POST', name(instance), { name: instance, migration: true, live }),
      /** Changes only the keys given, such as `limits.cpu` in `config` or the root disk's `size` in `devices`. */
      update: (instance: string, patch: Pick<InstancesPost, 'config' | 'devices'>) => async_('PATCH', name(instance), patch),
      /** Its live state, such as the addresses of its network interfaces. */
      state: (instance: string) => sync<InstanceState>('GET', `${name(instance)}/state`),
      /** Runs a command without a terminal, recording its output; read it with `output` once the operation ends. */
      exec: (instance: string, post: InstanceExecPost) =>
        async_('POST', `${name(instance)}/exec`, { ...post, 'record-output': true, 'wait-for-websocket': false, interactive: false }),
      /** A recorded output of `exec`, by the path in its ended operation's `metadata.output` (`"1"` is stdout, `"2"` stderr). */
      output: (path: string) => text(path),
      /** Writes a file into the instance: how a command gets its input, since `exec` has no stdin without a websocket. */
      push: (instance: string, path: string, content: string | Uint8Array | ReadableStream<Uint8Array>) =>
        sync<null>('POST', `${name(instance)}/files?path=${encodeURIComponent(path)}`, content),
      /** What the instance has written to its console since it started. */
      consoleLog: (instance: string) => text(`${name(instance)}/console`),
    },
    images: {
      /** Makes an image from a stopped instance; the operation's `metadata.fingerprint` names it. */
      publish: (instance: string, properties: Record<string, string> = {}) =>
        async_('POST', '/1.0/images', { source: { type: 'instance', name: instance }, properties }),
      delete: (fingerprint: string) => async_('DELETE', `/1.0/images/${fingerprint}`),
    },
    networks: {
      ...collection<Network, NetworksPost>('/1.0/networks'),
      forwards: (network: string) => collection<NetworkForward>(`/1.0/networks/${encodeURIComponent(network)}/forwards`),
      loadBalancers: (network: string) => collection<NetworkLoadBalancer>(`/1.0/networks/${encodeURIComponent(network)}/load-balancers`),
    },
    networkAcls: collection<NetworkAcl>('/1.0/network-acls'),
    /** Custom volumes in storage pool `pool` (block ones attach to VMs as disks), and each volume's snapshots. */
    storage: (pool: string) => {
      const base = `/1.0/storage-pools/${encodeURIComponent(pool)}/volumes/custom`
      const one = (volume: string) => `${base}/${encodeURIComponent(volume)}`
      return {
        volumes: {
          ...collection<StorageVolume, StorageVolumesPost>(base),
          update: (volume: string, put: StorageVolumePut) => sync<null>('PUT', one(volume), put),
          snapshots: (volume: string) => ({
            list: () => sync<StorageVolumeSnapshot[]>('GET', `${one(volume)}/snapshots?recursion=1`),
            create: (snapshot: string) => async_('POST', `${one(volume)}/snapshots`, { name: snapshot }),
            delete: (snapshot: string) => async_('DELETE', `${one(volume)}/snapshots/${encodeURIComponent(snapshot)}`),
          }),
        },
      }
    },
    cluster: {
      /**
       * A join token for a new member named `name`, as `incus cluster add` prints it: the base64 of the
       * operation's join details, which the new member's preseed takes as `cluster_token`.
       */
      async joinToken(name: string) {
        const operation = await async_('POST', '/1.0/cluster/members', { server_name: name })
        const m = operation.metadata as { serverName: string; secret: string; fingerprint: string; addresses: string[]; expiresAt: string }
        const token = { server_name: m.serverName, fingerprint: m.fingerprint, addresses: m.addresses, secret: m.secret, expires_at: m.expiresAt }
        return Buffer.from(JSON.stringify(token)).toString('base64')
      },
    },
    operations: {
      get: (id: string) => sync<Operation>('GET', `/1.0/operations/${id}`),
      /** Waits up to `timeout` seconds for the operation to end; throws if it failed. Returns it, still running if it timed out. */
      async wait(id: string, timeout = 30) {
        const operation = await sync<Operation>('GET', `/1.0/operations/${id}/wait?timeout=${timeout}`)
        if (operation.status === 'Failure' || operation.status === 'Cancelled') throw new IncusError(operation.err || operation.status, operation.status_code)
        return operation
      },
    },
  }
}

export type Incus = ReturnType<typeof incus>
export type * from '../types/incus.type'
export type * from '../types/network.type'
export type * from '../types/storage.type'
