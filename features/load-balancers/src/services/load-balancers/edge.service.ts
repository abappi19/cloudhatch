import { eq } from 'drizzle-orm'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'
import { getExposure } from '@cloudhatch/feature-exposure'
import { unseal } from '@cloudhatch/feature-iam'
import { callAgent } from '@cloudhatch/feature-nodes'
import { REGISTRY_HTTPS_BIND, registryHaproxy } from '@cloudhatch/feature-managed-services'
import { SITES_HTTPS_BIND, sitesHaproxy } from '@cloudhatch/feature-sites'
import { HAPROXY_PATH } from '@cloudhatch/protocol/haproxy'
import { loadBalancers } from '../../db/load-balancers.schema'
import { renderEdge } from '../../utils/edge.util'
import { renderHaproxy } from '../../utils/haproxy.util'
import { type ApplyHaproxy, groupsOf } from './load-balancer-jobs.service'

/**
 * Sends the HAProxy config to every ready edge node's agent, or, when none has the `edge` role, to
 * the control plane's node, where the service installed HAProxy (a one-node install); never to plain
 * compute nodes. Throws when there is none, or when a node refuses it, so the job retries.
 * ponytail: a node that was offline keeps its old config until the next change; reapply on reconnect once
 * that matters.
 */
export const haproxyOnEdgeNodes = async (files: Parameters<ApplyHaproxy>[0], call = callAgent) => {
  const ready = await db.select().from(nodes).where(eq(nodes.status, 'ready'))
  const role = ready.some((n) => n.roles.includes('edge')) ? 'edge' : 'control'
  const edges = ready.filter((n) => n.roles.includes(role))
  if (!edges.length) throw new Error('No edge node or control-plane node is ready to run the load balancers.')
  for (const node of edges) {
    const { status, body } = await call(node.id, 'PUT', HAPROXY_PATH, files)
    if (status !== 200) throw new Error(`Node ${node.name} refused the HAProxy config: ${(body as { error?: string } | null)?.error ?? status}`)
  }
}

/**
 * The edge nodes' whole HAProxy config: every HAProxy load balancer that isn't being deleted, the console
 * and ACME on ports 80 and 443, the sites (features/sites) and the registries (features/managed-services).
 */
export async function edgeConfig() {
  const live = (await db.select().from(loadBalancers).where(eq(loadBalancers.engine, 'haproxy'))).filter((lb) => lb.status !== 'deleting')
  const unsealed = live.map((lb) => ({ ...lb, certificates: Object.fromEntries(Object.entries(lb.certificates).map(([port, pem]) => [port, unseal(pem)])) }))
  const balancers = renderHaproxy(unsealed, await groupsOf(live))
  const sites = await sitesHaproxy()
  const registries = await registryHaproxy()
  const edge = renderEdge({
    consoleDomain: (await getExposure())?.domain ?? undefined,
    console: `127.0.0.1:${env.CLOUDHATCH_HTTPS_PORT}`,
    acme: `127.0.0.1:${env.CLOUDHATCH_HTTP_PORT}`,
    sitesHttp: sites.config !== '',
    passthrough: [
      { name: 'registries', bind: REGISTRY_HTTPS_BIND, hostnames: registries.hostnames },
      ...(Object.keys(sites.certificates).length ? [{ name: 'sites', bind: SITES_HTTPS_BIND }] : []),
    ],
  })
  return {
    config: [balancers.config, edge, sites.config, registries.config].filter(Boolean).join('\n'),
    certificates: { ...balancers.certificates, ...sites.certificates, ...registries.certificates },
  }
}

/** Renders the edge config and sends it to the edge nodes: what load balancer and site jobs run after a change. */
export const applyEdgeConfig = async (send: ApplyHaproxy = haproxyOnEdgeNodes) => send(await edgeConfig())
