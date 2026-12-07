import { and, eq, ne } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { seal } from '@cloudhatch/feature-iam'
import { loadBalancers } from '../../db/load-balancers.schema'
import type { Listener } from '../../types/load-balancer.type'
import { getTargetGroup } from '../target-groups/target-group.service'

/** A listener as the API takes it: an HTTPS one carries its certificate, chain and key as one PEM. */
export type ListenerInput = Listener & { certificate?: string }

/**
 * Checks a load balancer's listeners and splits off their certificates, sealed. Network load balancers take tcp
 * listeners and tcp groups, application ones http and https listeners and http groups, all in the VPC.
 * No two load balancers may listen on one address and port.
 */
export async function checkListeners(
  projectId: string,
  lb: { id?: string; type: 'network' | 'application'; vpcId: string; address: string },
  input: ListenerInput[],
) {
  const certificates: Record<string, string> = {}
  const ports = new Set<number>()
  for (const { certificate, ...listener } of input) {
    if ((lb.type === 'network') !== (listener.protocol === 'tcp')) throw status(400, `A ${lb.type} load balancer can't have a ${listener.protocol} listener.`)
    if (ports.has(listener.port)) throw status(400, `Port ${listener.port} is listed twice.`)
    ports.add(listener.port)
    if (listener.protocol === 'https') {
      if (!certificate) throw status(400, `The https listener on ${listener.port} needs a certificate.`)
      certificates[listener.port] = seal(certificate)
    }
    if (listener.rules?.length && listener.protocol === 'tcp') throw status(400, 'Rules apply to http and https listeners only.')
    if (listener.rules?.some((r) => !r.host && !r.pathPrefix)) throw status(400, 'A rule needs a host, a path prefix or both.')
    for (const id of [listener.targetGroupId, ...(listener.rules ?? []).map((r) => r.targetGroupId)]) {
      const group = await getTargetGroup(projectId, id)
      if (group.vpcId !== lb.vpcId) throw status(400, `Target group ${id} is in another VPC.`)
      if ((group.protocol === 'tcp') !== (listener.protocol === 'tcp'))
        throw status(400, `Target group ${id} is ${group.protocol}, which a ${listener.protocol} listener can't use.`)
    }
  }
  const others = await db
    .select()
    .from(loadBalancers)
    .where(and(eq(loadBalancers.address, lb.address), ne(loadBalancers.id, lb.id ?? '')))
  const clash = others.find((o) => o.listeners.some((l) => ports.has(l.port)))
  if (clash) throw status(409, `Load balancer ${clash.id} already listens on ${lb.address} on one of these ports.`)
  return { listeners: input.map(({ certificate: _, ...l }) => l), certificates }
}
