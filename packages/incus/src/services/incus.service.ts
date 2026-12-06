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

/**
 * A client for the Incus on `socket` (its unix socket, `/var/lib/incus/unix.socket` on a node), in Incus
 * project `project`. Calls that change something return their operation: wait on it with `wait`, or, from a
 * job step, return `delayMs` and check it on the next run.
 */
export function incus({ socket, project = 'default' }: { socket: string; project?: string }) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<IncusResponse<T>> {
    const url = new URL(path, 'http://incus')
    if (!url.searchParams.has('project')) url.searchParams.set('project', project)
    const res = await fetch(url, {
      method,
      unix: socket,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const answer = (await res.json()) as IncusResponse<T>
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

  return {
    server: () => sync<Server>('GET', '/1.0'),
    instances: {
      list: () => sync<Instance[]>('GET', '/1.0/instances?recursion=1'),
      get: (instance: string) => sync<Instance>('GET', name(instance)),
      create: (instance: InstancesPost) => async_('POST', '/1.0/instances', instance),
      setState: (instance: string, state: InstanceStatePut) => async_('PUT', `${name(instance)}/state`, state),
      delete: (instance: string) => async_('DELETE', name(instance)),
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
