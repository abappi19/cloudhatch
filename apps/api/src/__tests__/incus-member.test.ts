import { expect, test } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { ensureIncusMember } from '../incus-member'

test("a node's Incus joins the cluster once installed and given an overlay address, and only then", async () => {
  const [node] = await db
    .insert(nodes)
    .values({ name: 'node-m', roles: ['compute'], incus: 'missing' })
    .returning()
  const joined: [string, string][] = []
  let overlay: string | undefined
  const deps = { address: async () => overlay, join: async (id: string, address: string) => void joined.push([id, address]) }

  await ensureIncusMember(node!.id, deps) // Incus not installed yet
  await db.update(nodes).set({ incus: 'installed' }).where(eq(nodes.id, node!.id))
  await ensureIncusMember(node!.id, deps) // no overlay address yet
  overlay = '100.96.0.7'
  await ensureIncusMember(node!.id, deps)
  await db.update(nodes).set({ incus: 'ready' }).where(eq(nodes.id, node!.id))
  await ensureIncusMember(node!.id, deps) // a member already
  expect(joined).toEqual([[node!.id, '100.96.0.7']])
})
