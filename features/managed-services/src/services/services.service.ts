import { and, eq, getTableColumns, inArray, ne } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { putSecret, secretValue } from '@cloudhatch/feature-secrets'
import { enqueue } from '@cloudhatch/jobs'
import { engines, newCredentials, type EngineName, type RestoreFrom, type Size } from '@cloudhatch/managed'
import { managedServices, type serviceStatuses } from '../db/managed-services.schema'
import { giveQuota, takeQuota, usageOf } from './quota.service'
import { makeTokenKey } from './registry/token.service'

export type Service = typeof managedServices.$inferSelect
type Status = (typeof serviceStatuses)[number]

const { password: _, privateKey: _key, certificate: _certificate, ...shown } = getTableColumns(managedServices)
const live = ne(managedServices.status, 'deleted')

type Shown = Omit<Service, 'password' | 'privateKey' | 'certificate'>
/** What the API shows: the row without its password, with the port clients connect to. */
const present = <T extends Shown | undefined>(service: T) => service && { ...service, port: engines[service.engine as EngineName].port }

export const listServices = async (projectId: string) =>
  (
    await db
      .select(shown)
      .from(managedServices)
      .where(and(eq(managedServices.projectId, projectId), live))
      .orderBy(managedServices.name)
  ).map(present)

export const findService = async (projectId: string, id: string) =>
  present(
    await db
      .select(shown)
      .from(managedServices)
      .where(and(eq(managedServices.projectId, projectId), eq(managedServices.id, id), live))
      .get(),
  )

/** The whole row, for the jobs. */
export const loadService = async (id: string) => {
  const service = await db.select().from(managedServices).where(eq(managedServices.id, id)).get()
  if (!service) throw new Error(`Managed service ${id} is gone`)
  return service
}

export const updateService = (id: string, values: Partial<Service>) => db.update(managedServices).set(values).where(eq(managedServices.id, id))

/** Where the service's admin password is kept, in the project's secrets. */
export const passwordSecret = (service: Pick<Service, 'id'>) => `managed-services/${service.id}/admin`

export async function credentialsOf(service: Service) {
  const password = await secretValue(service.projectId, passwordSecret(service))
  if (password === undefined) throw new Error(`The admin password of ${service.name} is missing from the project's secrets`)
  return { username: service.username, password }
}

export const queueJob = (service: Pick<Service, 'id' | 'projectId'>, kind: string, actor: string, state: Record<string, unknown> = {}, runAt?: Date) =>
  enqueue({ kind: `managed.${kind}`, resourceType: 'managed-service', resourceId: service.id, projectId: service.projectId, actor, state, runAt })

/**
 * Moves the service from one of `from` to `to` and queues the job `kind`, or returns undefined when it
 * isn't in one of `from`. One UPDATE, so two requests can't both start a change.
 */
export async function requestChange(projectId: string, id: string, from: Status[], to: Status, kind: string, actor: string, state?: Record<string, unknown>) {
  const [service] = await db
    .update(managedServices)
    .set({ status: to })
    .where(and(eq(managedServices.projectId, projectId), eq(managedServices.id, id), inArray(managedServices.status, from)))
    .returning(shown)
  if (service) await queueJob(service, kind, actor, state)
  return present(service)
}

type Input = {
  name: string
  engine: EngineName
  version: string
  size: Size
  storageGb: number
  subnetId: string
  keepBackups?: number
  keepDays?: number | null
}

const insert = async (projectId: string, input: Input, linkedId?: string) => {
  const { username, password } = newCredentials()
  // The password column is no longer written (expand/contract: drop it a release later); the secret holds it.
  const [service] = await db
    .insert(managedServices)
    .values({ projectId, ...input, username, password: '', linkedId })
    .returning(shown)
  await putSecret(projectId, passwordSecret(service!), password, null, `The admin password of managed service ${input.name}`)
  return service!
}

const taken = async (projectId: string, name: string) =>
  db
    .select({ id: managedServices.id })
    .from(managedServices)
    .where(and(eq(managedServices.projectId, projectId), eq(managedServices.name, name), live))
    .get()

/**
 * Records a new service and queues its creation. An engine that keeps its data in another (Umami in
 * PostgreSQL) gets that one too, as `<name>-db`, created first. Returns 'version' for a version the engine
 * doesn't offer, 'taken' when the project has the name and 'quota' when the project's quotas can't fit it.
 */
export async function createService(projectId: string, input: Input, actor: string, apiUrl: string, restoreFrom?: RestoreFrom) {
  const engine = engines[input.engine]
  // A version of our own image that isn't published yet has no digest to run.
  if (!engine.versions[input.version]?.oci.digest) return 'version'
  const dbName = `${input.name}-db`
  if ((await taken(projectId, input.name)) || (engine.requires && (await taken(projectId, dbName)))) return 'taken'
  if (!(await takeQuota(projectId, usageOf(input.size, input.storageGb)))) return 'quota'
  if (engine.requires && !(await takeQuota(projectId, usageOf(input.size, input.storageGb)))) {
    await giveQuota(projectId, usageOf(input.size, input.storageGb))
    return 'quota'
  }
  let linked
  if (engine.requires) {
    linked = await insert(projectId, { ...input, ...engine.requires, engine: engine.requires.engine as EngineName, name: dbName })
    await queueJob(linked, 'create', actor)
  }
  const service = await insert(projectId, input, linked?.id)
  if (engine.tokenAuth) await makeTokenKey(service)
  await queueJob(service, 'create', actor, { ...(engine.tokenAuth ? { realm: `${apiUrl}/v1/registry/token` } : {}), ...(restoreFrom ? { restoreFrom } : {}) })
  return present(service)
}

/** Changes how long the service's daily backups are kept; the next daily backup drops what falls outside. */
export async function setRetention(projectId: string, id: string, retention: Pick<Input, 'keepBackups' | 'keepDays'>, principal: Principal | null) {
  const [service] = await db
    .update(managedServices)
    .set(retention)
    .where(and(eq(managedServices.projectId, projectId), eq(managedServices.id, id), live))
    .returning(shown)
  if (service) await record(principal, { projectId, resourceType: 'managed-service', resourceId: id, action: 'managed.update' })
  return present(service)
}

/** The answer to a change: 202 with the service once queued, 409 when it isn't in a state that allows it, 404 when there is none. */
export async function answerChange(projectId: string, id: string, service: Awaited<ReturnType<typeof requestChange>>, allowed: string) {
  if (service) return status(202, service)
  return (await findService(projectId, id)) ? status(409, `The service must be ${allowed} for this`) : status(404, 'Managed service not found')
}
