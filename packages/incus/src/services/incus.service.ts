import type { NetworkAcl, NetworkForward, NetworkLoadBalancer, NetworksPost, Network } from '../types/network.type'
import type { Instance, InstanceStatePut, InstancesPost, IncusResponse, Operation, Server } from '../types/incus.type'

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

/** Sends one request to Incus and returns its status and parsed JSON body. */
export type IncusTransport = (method: string, path: string, body?: unknown) => Promise<{ status: number; body: unknown }>

/** Talks to the Incus on this machine over its unix socket (`/var/lib/incus/unix.socket` on a node). */
export const unixTransport =
  (socket: string): IncusTransport =>
  async (method, path, body) => {
    const json = body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    const res = await fetch(new URL(path, 'http://incus'), { method, unix: socket, ...json })
    return { status: res.status, body: await res.json() }
  }

/**
 * A client for one Incus, in Incus project `project`, reached through `transport` (the local unix socket, or
 * a node's agent from the control plane) or `socket` as a shortcut for the unix one. Calls that change
 * something return their operation: wait on it with `operations.wait`, or, from a job step, return `delayMs`
 * and check it on the next run.
 */
export function incus({ socket, transport = unixTransport(socket!), project = 'default' }: { socket?: string; transport?: IncusTransport; project?: string }) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<IncusResponse<T>> {
    const url = new URL(path, 'http://incus')
    if (!url.searchParams.has('project')) url.searchParams.set('project', project)
    const answer = (await transport(method, url.pathname + url.search, body)).body as IncusResponse<T>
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
  // A collection Incus answers synchronously, keyed by name or, for forwards and load balancers, address.
  const collection = <T, Post = T>(base: string) => ({
    list: () => sync<T[]>('GET', `${base}?recursion=1`),
    get: (key: string) => sync<T>('GET', `${base}/${encodeURIComponent(key)}`),
    create: (body: Post) => sync<null>('POST', base, body),
    update: (key: string, body: Post) => sync<null>('PUT', `${base}/${encodeURIComponent(key)}`, body),
    delete: (key: string) => sync<null>('DELETE', `${base}/${encodeURIComponent(key)}`),
  })

  return {
    server: () => sync<Server>('GET', '/1.0'),
    instances: {
      list: () => sync<Instance[]>('GET', '/1.0/instances?recursion=1'),
      get: (instance: string) => sync<Instance>('GET', name(instance)),
      create: (instance: InstancesPost) => async_('POST', '/1.0/instances', instance),
      setState: (instance: string, state: InstanceStatePut) => async_('PUT', `${name(instance)}/state`, state),
      delete: (instance: string) => async_('DELETE', name(instance)),
    },
    networks: {
      ...collection<Network, NetworksPost>('/1.0/networks'),
      forwards: (network: string) => collection<NetworkForward>(`/1.0/networks/${encodeURIComponent(network)}/forwards`),
      loadBalancers: (network: string) => collection<NetworkLoadBalancer>(`/1.0/networks/${encodeURIComponent(network)}/load-balancers`),
    },
    networkAcls: collection<NetworkAcl>('/1.0/network-acls'),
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
