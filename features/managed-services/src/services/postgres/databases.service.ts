import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { psql } from './psql.service'

const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, name: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message: `Database ${name}` })

export const listDatabases = async (projectId: string, serviceId: string) =>
  (
    await psql(projectId, serviceId, "select datname, pg_get_userbyid(datdba) from pg_database where not datistemplate and datname <> 'postgres' order by 1")
  ).map((row) => {
    const [name, owner] = row.split('|')
    return { name: name!, owner: owner! }
  })

export async function createDatabase(projectId: string, serviceId: string, { name, owner }: { name: string; owner?: string }, principal: Principal | null) {
  await psql(projectId, serviceId, `create database "${name}"${owner ? ` owner "${owner}"` : ''}`)
  await log(principal, projectId, serviceId, 'managed.database.create', name)
  return { name, owner: owner ?? 'admin' }
}

export async function dropDatabase(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  await psql(projectId, serviceId, `drop database "${name}" with (force)`)
  await log(principal, projectId, serviceId, 'managed.database.drop', name)
}
