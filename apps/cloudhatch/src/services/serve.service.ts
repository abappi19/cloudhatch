import { Elysia } from 'elysia'
import { app } from '@cloudhatch/api'
import { env } from '@cloudhatch/core/consts/env'
import { migrate } from '@cloudhatch/db/migrate'
import { getExposure, httpApp, tlsCertificate } from '@cloudhatch/feature-exposure'
import { agentListener, joinListener, registerLocalNode } from '@cloudhatch/feature-nodes'
import { agentListenerTls } from '@cloudhatch/feature-pki'
import { getCluster } from '@cloudhatch/feature-setup'
import { INCUS_SOCKET } from '@cloudhatch/installer/consts/incus'
import { consoleRoute } from '../routes/console.route'
import { versionRoute } from '../routes/version.route'
import { runAgent } from './agent.service'
import { prepareNode } from './join.service'
import { nodeName } from '../utils/node-name.util'

const SETUP_POLL_MS = 5000

/**
 * Once the first-run setup is done, and if it gave this machine the compute role, runs this machine's own
 * agent against the control plane at `url`. With `prepare` (as root), it first installs Incus; the control
 * plane then sets it up as a cluster member through the agent, like any node's.
 * ponytail: polls for the setup every 5 s; an event from features/setup would save the poll.
 */
export async function startLocalAgent(url: string, { socket = INCUS_SOCKET, prepare = process.getuid?.() === 0 } = {}) {
  const cluster = await getCluster()
  if (!cluster?.setupAt) {
    setTimeout(() => startLocalAgent(url, { socket, prepare }), SETUP_POLL_MS)
    return undefined
  }
  if (!cluster.roles?.includes('compute')) return undefined
  if (prepare) await prepareNode()
  return runAgent({ url, ...(await registerLocalNode(nodeName(), cluster.roles)) }, { socket })
}

// Exit code that makes the service restart (systemd's Restart=on-failure): Bun can't swap a listening
// server's certificate (server.reload keeps the old one), so a new certificate means a new process.
const RESTART = 75
const CHECK_MS = 60 * 60_000

/** What the listeners depend on: the certificate, and the public domain that needs port 80. */
const exposure = async () => ({ tls: await tlsCertificate(), domain: (await getExposure())?.domain })

/**
 * The control plane: migrates the database, serves the API and the console (plain HTTP on CLOUDHATCH_PORT,
 * or HTTPS on CLOUDHATCH_HTTPS_PORT once public exposure has a certificate), listens on CLOUDHATCH_HTTP_PORT
 * for ACME challenges and the redirect to HTTPS while a public domain is set, and runs this machine's agent
 * when it computes; the agents' websocket and joining have listeners of their own (CLOUDHATCH_AGENT_PORT,
 * CLOUDHATCH_JOIN_PORT). Every hour it looks again, and restarts when the certificate or the domain changed.
 */
export async function serveControlPlane() {
  migrate()
  const start = await exposure()
  const port = start.tls ? env.CLOUDHATCH_HTTPS_PORT : env.CLOUDHATCH_PORT
  const server = new Elysia().use(app).use(versionRoute).use(consoleRoute).listen({ port, tls: start.tls })
  console.log(`Listening on ${start.tls ? 'https' : 'http'}://localhost:${port}`)
  if (start.domain) {
    try {
      httpApp.listen(env.CLOUDHATCH_HTTP_PORT)
    } catch (error) {
      console.error(`Port ${env.CLOUDHATCH_HTTP_PORT} is not free, so certificates can't be issued over HTTP: ${(error as Error).message}`)
    }
  }
  setInterval(async () => {
    const now = await exposure()
    if (now.tls?.cert === start.tls?.cert && now.domain === start.domain) return
    console.log('The certificate or the public domain changed. Restarting to serve it.')
    process.exit(RESTART)
  }, CHECK_MS)
  // The agents' listeners, with the internal CA's server certificate: the websocket for agents with a
  // certificate from the same CA, and joining for new nodes that have none yet.
  const agentTls = await agentListenerTls()
  new Elysia().use(agentListener).listen({ port: env.CLOUDHATCH_AGENT_PORT, tls: agentTls })
  new Elysia().use(joinListener).listen({ port: env.CLOUDHATCH_JOIN_PORT, tls: { cert: agentTls.cert, key: agentTls.key } })
  await startLocalAgent(`wss://localhost:${env.CLOUDHATCH_AGENT_PORT}`).catch((error) =>
    console.error(`This machine's agent didn't start: ${(error as Error).message}`),
  )
  return server
}
