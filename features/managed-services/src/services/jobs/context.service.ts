import { IncusError } from '@cloudhatch/incus'
import { engines, type Engine, type EngineName } from '@cloudhatch/managed'
import { deps } from '../deps.service'
import { loadService } from '../services.service'

/** The service a job works on, with its engine and its node's Incus (once it is placed). */
export async function context(serviceId: string) {
  const service = await loadService(serviceId)
  const engine: Engine = engines[service.engine as EngineName]
  return { service, engine, incus: deps().incus(service.nodeId ?? '') }
}

/** Runs `call`, and answers undefined when Incus says the instance isn't there. */
export async function unlessMissing<T>(call: () => Promise<T>) {
  try {
    return await call()
  } catch (error) {
    if (error instanceof IncusError && error.code === 404) return undefined
    throw error
  }
}
