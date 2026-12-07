import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { runSql } from './sql.service'

const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, name: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message: `Database ${name}` })

export const listDatabases = async (projectId: string, serviceId: string) =>
  (await runSql(projectId, serviceId, (sql) => sql.listDatabases)).map(([name, owner]) => ({ name: name!, owner: owner! }))

export async function createDatabase(projectId: string, serviceId: string, { name, owner }: { name: string; owner?: string }, principal: Principal | null) {
  await runSql(projectId, serviceId, (sql) => sql.createDatabase(name, owner))
  await log(principal, projectId, serviceId, 'managed.database.create', name)
  return { name, owner: owner ?? 'admin' }
}

export async function dropDatabase(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  await runSql(projectId, serviceId, (sql) => sql.dropDatabase(name))
  await log(principal, projectId, serviceId, 'managed.database.drop', name)
}
