import type { Role } from '../consts/roles.const'
import { inProject } from '../queries/resource.query'
import { ok } from './api.service'

// A project's service accounts: users that only belong to it, for automation, with their API tokens and
// access keys. Every secret is in the answer that makes it, and never shown again.
const accounts = (project: string) => inProject(project)['service-accounts']

export const listServiceAccounts = (project: string) => ok(accounts(project).get())
export const createServiceAccount = (project: string, name: string, role: Role) => ok(accounts(project).post({ name, role }))
export const listAccountKeys = (project: string, account: string) => ok(accounts(project)({ account })['access-keys'].get())
export const createAccountKey = (project: string, account: string) => ok(accounts(project)({ account })['access-keys'].post({}))
export const revokeAccountKey = (project: string, account: string, key: string) => ok(accounts(project)({ account })['access-keys']({ key }).delete())
export const createAccountToken = (project: string, account: string, name: string) => ok(accounts(project)({ account }).tokens.post({ name }))

/** The project's quotas, and a cluster admin's change to one (null: no limit). */
export const listQuotas = (project: string) => ok(inProject(project).quotas.get())
export const setQuota = (project: string, resource: string, limit: number | null) =>
  ok(
    inProject(project)
      .quotas({ resource: resource as never })
      .put({ limit }),
  )
