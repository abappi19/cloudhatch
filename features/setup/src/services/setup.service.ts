import { randomBytes } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import type { nodeRoles } from '@cloudhatch/db/schema/nodes.schema'
import { createUser, record } from '@cloudhatch/feature-iam'
import { cluster } from '../db/setup.schema'

export type SetupInput = { admin: { username: string; password: string }; clusterName: string; roles: (typeof nodeRoles)[number][] }

const hash = (token: string) => new Bun.CryptoHasher('sha256').update(token).digest('hex')

export const getCluster = async () => (await db.select().from(cluster).where(eq(cluster.id, 1)))[0]

/**
 * A new one-time setup token while setup isn't done, replacing any earlier one, or undefined once it is.
 * `cloudhatch setup-token` and a control plane started from a terminal print it; only its SHA-256 is kept.
 */
export async function issueSetupToken() {
  if ((await getCluster())?.setupAt) return undefined
  const token = randomBytes(24).toString('base64url')
  await db
    .insert(cluster)
    .values({ id: 1, setupTokenHash: hash(token) })
    .onConflictDoUpdate({ target: cluster.id, set: { setupTokenHash: hash(token) } })
  return token
}

/**
 * The first-run setup: the first cluster admin, the cluster's name, this machine's roles, and a default
 * org and project. `init --non-interactive` calls it directly; the API calls it through `setUpWithToken`.
 * Undefined when setup is already done.
 */
export async function setUp(input: SetupInput) {
  if ((await getCluster())?.setupAt) return undefined
  const admin = await createUser({ ...input.admin, admin: true })
  if (!admin) return undefined
  await db.insert(orgs).values({ name: 'default' }).onConflictDoNothing()
  const [org] = await db.select().from(orgs).where(eq(orgs.name, 'default'))
  await db.insert(projects).values({ orgId: org!.id, name: 'default' }).onConflictDoNothing()
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.orgId, org!.id), eq(projects.name, 'default')))
  const values = { name: input.clusterName, roles: input.roles, setupTokenHash: null, setupAt: new Date() }
  await db
    .insert(cluster)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: cluster.id, set: values })

  const principal = { kind: 'user', id: admin.id, admin: true, via: 'session', credentialId: '' } as const
  await record(principal, { resourceType: 'user', resourceId: admin.id, action: 'user.create', message: admin.username })
  await record(principal, { resourceType: 'cluster', resourceId: 'cluster', action: 'cluster.setup', message: input.clusterName })
  return { admin, org: org!, project: project! }
}

/**
 * Runs the setup when `token` is the current setup token. The token is used up first, in one update, so
 * of two requests with it only one gets through; if the setup then fails, the token is put back.
 */
export async function setUpWithToken(token: string, input: SetupInput) {
  const tokenHash = hash(token)
  const used = await db
    .update(cluster)
    .set({ setupTokenHash: null })
    .where(and(eq(cluster.id, 1), eq(cluster.setupTokenHash, tokenHash), isNull(cluster.setupAt)))
    .returning({ id: cluster.id })
  if (!used.length) return 'bad-token' as const
  const done = await setUp(input)
  if (!done)
    await db
      .update(cluster)
      .set({ setupTokenHash: tokenHash })
      .where(and(eq(cluster.id, 1), isNull(cluster.setupAt)))
  return done ?? ('taken' as const)
}
