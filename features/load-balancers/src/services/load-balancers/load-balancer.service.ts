import { and, eq } from 'drizzle-orm'
import { status } from 'elysia'
import { db } from '@cloudhatch/db'
import { enqueue } from '@cloudhatch/jobs'
import { getSubnet, getVpc, parseIp } from '@cloudhatch/feature-vpcs'
import { loadBalancers } from '../../db/load-balancers.schema'
import { applyLoadBalancer } from './apply.service'
import { checkListeners, type ListenerInput } from './listeners.service'

type Row = typeof loadBalancers.$inferSelect
/** A load balancer as the API shows it: never its certificates' keys. */
const view = ({ certificates: _, ...lb }: Row) => lb

export const listLoadBalancers = async (projectId: string) => (await db.select().from(loadBalancers).where(eq(loadBalancers.projectId, projectId))).map(view)

async function find(projectId: string, id: string) {
  const [lb] = await db
    .select()
    .from(loadBalancers)
    .where(and(eq(loadBalancers.projectId, projectId), eq(loadBalancers.id, id)))
  if (!lb) throw status(404, 'Load balancer not found')
  return lb
}

export const getLoadBalancer = async (projectId: string, id: string) => view(await find(projectId, id))

/**
 * Adds a load balancer in a subnet, listening on `address`: one the edge nodes answer on for HAProxy, or
 * one in the OVN uplink's ranges for a network load balancer in OVN mode.
 */
export async function createLoadBalancer(
  projectId: string,
  body: { name: string; type: 'network' | 'application'; subnetId: string; address: string; listeners: ListenerInput[] },
  actor: string,
) {
  if (parseIp(body.address) === undefined) throw status(400, `${body.address} is not an IPv4 address.`)
  const subnet = await getSubnet(projectId, body.subnetId)
  const vpc = await getVpc(projectId, subnet.vpcId)
  const { listeners, certificates } = await checkListeners(projectId, { ...body, vpcId: vpc.id }, body.listeners)
  const [taken] = await db
    .select()
    .from(loadBalancers)
    .where(and(eq(loadBalancers.projectId, projectId), eq(loadBalancers.name, body.name)))
  if (taken) throw status(409, `A load balancer named ${body.name} exists already.`)
  const engine = body.type === 'network' && vpc.mode === 'ovn' ? 'ovn' : 'haproxy'
  const [lb] = await db
    .insert(loadBalancers)
    .values({ projectId, subnetId: subnet.id, name: body.name, type: body.type, engine, address: body.address, listeners, certificates })
    .returning()
  await applyLoadBalancer(lb!, actor)
  return view(lb!)
}

export async function setListeners(projectId: string, id: string, input: ListenerInput[], actor: string) {
  const lb = await find(projectId, id)
  const subnet = await getSubnet(projectId, lb.subnetId)
  const { listeners, certificates } = await checkListeners(projectId, { ...lb, vpcId: subnet.vpcId }, input)
  const [saved] = await db.update(loadBalancers).set({ listeners, certificates, status: 'pending' }).where(eq(loadBalancers.id, id)).returning()
  await applyLoadBalancer(saved!, actor)
  return view(saved!)
}

export async function deleteLoadBalancer(projectId: string, id: string, actor: string) {
  await find(projectId, id)
  const [saved] = await db.update(loadBalancers).set({ status: 'deleting' }).where(eq(loadBalancers.id, id)).returning()
  await enqueue({ kind: 'load-balancer.delete', resourceType: 'load-balancer', resourceId: id, projectId, actor })
  return view(saved!)
}
