import { afterAll, vi } from 'vitest'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { imageJobs } from '@cloudhatch/feature-images'
import { keyPairs } from '@cloudhatch/feature-keypairs'
import { runOne } from '@cloudhatch/jobs'
import { instanceJobs, instancesFeature } from '..'

/** The fake Incus `incusFor` reaches for every node in these tests (see the vi.mock in each test file). */
export const fake = (socket: string) => {
  const server = startFakeIncus(socket, { images: ['debian/12/cloud', 'ubuntu/24.04/cloud', 'alpine/3.22/cloud'] })
  afterAll(() => server.stop())
  return server
}

const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
export const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
export const [node] = await db
  .insert(nodes)
  .values({ name: 'node-1', roles: ['compute'], status: 'ready', arch: 'x86_64', cpus: 64, memoryMb: 262144, kvm: true })
  .returning()

export const call = async (method: string, path = '', body?: unknown) => {
  const res = await instancesFeature.handle(
    new Request(`http://localhost/v1/projects/${project!.id}/instances${path}`, {
      method,
      headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  )
  const text = await res.text()
  return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text }
}

/** Runs every due job until none is left, moving the clock past each retry's backoff `rounds` times. */
export async function runJobs(rounds = 1) {
  for (let i = 0; i < rounds; i++) {
    while (await runOne({ ...instanceJobs, ...imageJobs }, 'test'));
    if (rounds > 1) vi.setSystemTime(Date.now() + 600_000)
  }
}

/** Saves a key pair in the test project and returns its ID. */
export const insertKey = async (publicKey: string) =>
  (await db.insert(keyPairs).values({ projectId: project!.id, name: 'laptop', type: 'ssh-ed25519', publicKey, fingerprint: 'SHA256:test' }).returning())[0]!.id
