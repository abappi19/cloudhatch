import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { newCredentials } from '@cloudhatch/managed'
import { scramVerifier } from '../../utils/scram.util'
import { psql } from './psql.service'

// The password is generated, returned once and never stored or logged. PostgreSQL gets only its SCRAM verifier,
// so the password never shows in the instance's process list or a statement log.
const log = (principal: Principal | null, projectId: string, serviceId: string, action: string, name: string) =>
  record(principal, { projectId, resourceType: 'managed-service', resourceId: serviceId, action, message: `User ${name}` })

export const listUsers = async (projectId: string, serviceId: string) =>
  (await psql(projectId, serviceId, "select rolname from pg_roles where rolcanlogin and rolname <> 'admin' order by 1")).map((name) => ({ name }))

export async function createUser(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  const { password } = newCredentials()
  await psql(projectId, serviceId, `create role "${name}" login password '${scramVerifier(password)}'`)
  await log(principal, projectId, serviceId, 'managed.user.create', name)
  return { name, password }
}

export async function resetPassword(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  const { password } = newCredentials()
  await psql(projectId, serviceId, `alter role "${name}" password '${scramVerifier(password)}'`)
  await log(principal, projectId, serviceId, 'managed.user.password', name)
  return { name, password }
}

export async function dropUser(projectId: string, serviceId: string, name: string, principal: Principal | null) {
  await psql(projectId, serviceId, `drop role "${name}"`)
  await log(principal, projectId, serviceId, 'managed.user.drop', name)
}
