import { IncusError } from '@cloudhatch/incus'

const missing = (error: unknown) => error instanceof IncusError && error.code === 404

type Resource<T> = {
  get(key: string): Promise<unknown>
  create(body: T): Promise<unknown>
  update(key: string, body: T): Promise<unknown>
  delete(key: string): Promise<unknown>
}

/** Creates the Incus object, or replaces it when it is there already, so a job step can run twice. */
export async function upsert<T>(resource: Resource<T>, key: string, body: T) {
  try {
    await resource.get(key)
  } catch (error) {
    if (!missing(error)) throw error
    return resource.create(body)
  }
  return resource.update(key, body)
}

/** Deletes the Incus object, and is done when it is gone already. */
export async function remove(resource: Pick<Resource<never>, 'delete'>, key: string) {
  try {
    await resource.delete(key)
  } catch (error) {
    if (!missing(error)) throw error
  }
}

/** How long a delete job waits before trying again while something still uses what it deletes. */
export const WAIT_MS = 5000

/**
 * Like `remove`, but false while Incus refuses because something still uses it (a network with NICs, an
 * ACL on a NIC: a 400), so the job waits and tries again instead of failing.
 */
export async function removeOrWait(resource: Pick<Resource<never>, 'delete'>, key: string) {
  try {
    await remove(resource, key)
    return true
  } catch (error) {
    if (error instanceof IncusError && error.code === 400) return false
    throw error
  }
}
