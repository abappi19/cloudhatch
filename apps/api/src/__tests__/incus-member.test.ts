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
  const deps = { address: async () => overlay, own: async () => '192.0.2.10', join: async (id: string, address: string) => void joined.push([id, address]) }
  await db.insert(nodes).values({ name: 'node-other', roles: ['compute'] }) // a second node: this one waits for the overlay

  await ensureIncusMember(node!.id, deps) // Incus not installed yet
  await db.update(nodes).set({ incus: 'installed' }).where(eq(nodes.id, node!.id))
  await ensureIncusMember(node!.id, deps) // no overlay address yet
  overlay = '100.96.0.7'
  await ensureIncusMember(node!.id, deps)
  await db.update(nodes).set({ incus: 'ready' }).where(eq(nodes.id, node!.id))
  await ensureIncusMember(node!.id, deps) // a member already
  expect(joined).toEqual([[node!.id, '100.96.0.7']])
})

test('the only node sets its Incus up on its own address without waiting for the overlay, and says once while it waits', async () => {
  await db.delete(nodes)
  const [node] = await db
    .insert(nodes)
    .values({ name: 'node-alone', roles: ['compute'], incus: 'installed' })
    .returning()
  const joined: [string, string][] = []
  const said: string[] = []
  const deps = {
    address: async () => undefined,
    log: (line: string) => void said.push(line),
    join: async (id: string, address: string) => void joined.push([id, address]),
  }
  await ensureIncusMember(node!.id, { ...deps, own: async () => undefined }) // its agent hasn't answered yet
  await ensureIncusMember(node!.id, { ...deps, own: async () => undefined })
  expect(said).toEqual([`Node ${node!.id}: waiting for its WireGuard overlay address before setting up its Incus.`])
  await ensureIncusMember(node!.id, { ...deps, own: async () => '192.0.2.10' })
  expect(joined).toEqual([[node!.id, '192.0.2.10']])
})
