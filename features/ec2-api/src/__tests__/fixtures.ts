import { EC2Client } from '@aws-sdk/client-ec2'
import { Elysia } from 'elysia'
import { afterAll } from 'vitest'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { orgs, projects } from '@cloudhatch/db/schema/orgs.schema'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { createAccessKey, createUser, iam, projectMembers, type Role } from '@cloudhatch/feature-iam'
import { instanceJobs } from '@cloudhatch/feature-instances'
import { incusFor } from '@cloudhatch/feature-nodes'
import { volumeJobs, volumesFeature } from '@cloudhatch/feature-volumes'
import { vpcJobs, vpcsFeature } from '@cloudhatch/feature-vpcs'
import { combineHandlers, runOne } from '@cloudhatch/jobs'
import { ec2Feature } from '..'

/**
 * The API on a real port, for the stock AWS SDK EC2 client, with every node's Incus the fake on `socket`
 * (each test file mocks @cloudhatch/feature-nodes' `incusFor` to reach it). VPCs and volumes are mounted
 * for the setup the EC2 calls need.
 */
export async function ec2Server(socket: string) {
  const fake = startFakeIncus(socket, { images: ['debian/12/cloud'] })
  const app = new Elysia().use(guard).use(iam).use(ec2Feature).use(vpcsFeature).use(volumesFeature).listen(0)
  afterAll(async () => {
    await app.stop()
    await fake.stop()
  })
  const [org] = await db.insert(orgs).values({ name: 'acme' }).returning()
  const [project] = await db.insert(projects).values({ orgId: org!.id, name: 'web' }).returning()
  await db.insert(nodes).values({ name: 'node-1', roles: ['compute'], status: 'ready', arch: 'x86_64', cpus: 64, memoryMb: 262144, kvm: true })

  let n = 0
  /** An EC2 client signed with a new user's access key, the user holding `role` on the project. */
  const client = async (role: Role, region = project!.id) => {
    const user = (await createUser({ username: `user${++n}`, password: 'correct horse battery' }))!
    await db.insert(projectMembers).values({ projectId: project!.id, userId: user.id, role })
    const key = await createAccessKey(user.id)
    return new EC2Client({ region, endpoint: `http://localhost:${app.server!.port}/ec2`, credentials: { accessKeyId: key.id, secretAccessKey: key.secret } })
  }
  /** Calls the REST API as the admin. */
  const rest = async (method: string, path: string, body?: unknown) =>
    (
      await app.handle(
        new Request(`http://localhost/v1/projects/${project!.id}${path}`, {
          method,
          headers: { authorization: 'Bearer test-admin-token', 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      )
    ).json()
  const handlers = combineHandlers(instanceJobs, vpcJobs(incusFor()), volumeJobs(incusFor))
  const runJobs = async () => {
    while (await runOne(handlers, 'test'));
  }
  return { fake, project: project!, client, rest, runJobs }
}

/** Why an SDK call failed: EC2's error code, or undefined when it didn't. */
export const errorOf = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: Error) => error.name,
  )
