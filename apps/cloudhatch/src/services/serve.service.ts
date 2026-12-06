import { Elysia } from 'elysia'
import { app } from '@cloudhatch/api'
import { env } from '@cloudhatch/core/consts/env'
import { migrate } from '@cloudhatch/db/migrate'
import { incusJoinFor, registerLocalNode } from '@cloudhatch/feature-nodes'
import { getCluster } from '@cloudhatch/feature-setup'
import { INCUS_SOCKET } from '@cloudhatch/installer/consts/incus'
import { runAgent } from './agent.service'
import { prepareNode } from './join.service'
import { nodeName } from '../utils/node-name.util'

const SETUP_POLL_MS = 5000

/**
 * Once the first-run setup is done, and if it gave this machine the compute role, runs this machine's own
 * agent against the control plane at `url`. With `prepare` (as root), it first installs Incus and sets it up
 * as a member of the Incus cluster (starting the cluster when it is the first node).
 * ponytail: polls for the setup every 5 s; an event from features/setup would save the poll.
 */
export async function startLocalAgent(url: string, { socket = INCUS_SOCKET, prepare = process.getuid?.() === 0 } = {}) {
  const cluster = await getCluster()
  if (!cluster?.setupAt) {
    setTimeout(() => startLocalAgent(url, { socket, prepare }), SETUP_POLL_MS)
    return undefined
  }
  if (!cluster.roles?.includes('compute')) return undefined
  const credentials = await registerLocalNode(nodeName(), cluster.roles)
  if (prepare) await prepareNode({ nodeId: credentials.nodeId, incus: await incusJoinFor(credentials.nodeId) })
  return runAgent({ url, ...credentials }, { socket })
}

/** The control plane: migrates the database, serves the API, and runs this machine's agent when it computes. */
export async function serveControlPlane() {
  migrate()
  const server = new Elysia().use(app).listen(env.CLOUDHATCH_PORT)
  const url = `http://localhost:${env.CLOUDHATCH_PORT}`
  console.log(`Listening on ${url}`)
  await startLocalAgent(url).catch((error) => console.error(`This machine's agent didn't start: ${(error as Error).message}`))
  return server
}
