import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { newCredentials } from '@cloudhatch/managed'
import { runSql } from './sql.service'

// The password is generated, returned once and never stored or logged. The engine gets only its hash (the
// dialect's job), so the password never shows in the instance's process list or a statement log.
const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, name: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message: `User ${name}` })

export const listUsers = async (projectId: string, serviceId: string) =>
  (await runSql(projectId, serviceId, (sql) => sql.listUsers)).map(([name]) => ({ name: name! }))

export async function createUser(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  const { password } = newCredentials()
  await runSql(projectId, serviceId, (sql) => sql.createUser(name, password))
  await log(principal, projectId, serviceId, 'managed.user.create', name)
  return { name, password }
}

export async function resetPassword(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  const { password } = newCredentials()
  await runSql(projectId, serviceId, (sql) => sql.setPassword(name, password))
  await log(principal, projectId, serviceId, 'managed.user.password', name)
  return { name, password }
}

export async function dropUser(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  await runSql(projectId, serviceId, (sql) => sql.dropUser(name))
  await log(principal, projectId, serviceId, 'managed.user.drop', name)
}
