import { and, eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { securityGroups } from '../db/security-groups.schema'
import { subnets, vpcs } from '../db/vpcs.schema'
import { formatCidr, overlaps, parseCidr } from '../utils/cidr.util'
import { createSecurityGroup } from './security-groups/security-group.service'
import { createSubnet } from './vpcs/subnet.service'
import { createVpc } from './vpcs/vpc.service'

const NAME = 'default'

/**
 * Finds a row, or makes it. Two first launches in one project can both find nothing and both make it; the
 * unique indexes on (project, name) and (vpc, name) refuse the second, which then reads the first's.
 */
async function foundOrMade<T>(find: () => Promise<T | undefined>, make: () => Promise<T>) {
  const found = await find()
  if (found) return found
  try {
    return await make()
  } catch (error) {
    const winner = await find()
    if (winner) return winner
    throw error
  }
}

/**
 * The project's default network, made the first time something is launched without one: a `default` VPC, a
 * `default` subnet with NAT, and a `default` security group that lets SSH and ping in from anywhere and
 * everything in from the subnet's own block (rules take blocks, not groups), with all egress open. Each part
 * is found if it exists, so this is safe to call on every launch and from parallel ones.
 * ponytail: the VPC takes the first free 10.N.0.0/16 from N=200 and the subnet the first free /24 in it. Calls
 * run one at a time in this process, which is enough while there is one API process; with several, a database
 * lock or a unique block would replace it.
 */
export const ensureDefaultNetwork = (projectId: string, actor: string) =>
  (queue = queue.then(
    () => make(projectId, actor),
    () => make(projectId, actor),
  ))

// One at a time: two projects choosing a free block together would choose the same one.
let queue: Promise<unknown> = Promise.resolve()

async function make(projectId: string, actor: string) {
  const vpc = await foundOrMade(
    async () =>
      (
        await db
          .select()
          .from(vpcs)
          .where(and(eq(vpcs.projectId, projectId), eq(vpcs.name, NAME)))
      )[0],
    async () => {
      const taken = (await db.select({ cidrBlock: subnets.cidrBlock }).from(subnets)).map((s) => parseCidr(s.cidrBlock)!)
      for (let n = 200; n < 250; n++) {
        const block = `10.${n}.0.0/16`
        if (!taken.some((t) => overlaps(t, parseCidr(block)!))) return createVpc(projectId, { name: NAME, cidrBlock: block }, actor)
      }
      throw new Error('No free 10.200.0.0/16 to 10.249.0.0/16 block is left for the default VPC.')
    },
  )
  const subnet = await foundOrMade(
    async () =>
      (
        await db
          .select()
          .from(subnets)
          .where(and(eq(subnets.vpcId, vpc.id), eq(subnets.name, NAME)))
      )[0],
    async () => {
      const [a, b] = vpc.cidrBlock.split('.')
      let last: unknown
      for (let k = 0; k < 256; k++) {
        try {
          return await createSubnet(projectId, vpc.id, { name: NAME, cidrBlock: `${a}.${b}.${k}.0/24`, nat: true }, actor)
        } catch (error) {
          last = error // that block is taken, or the VPC is smaller than a /16: try the next
        }
      }
      throw last
    },
  )
  const group = await foundOrMade(
    async () =>
      (
        await db
          .select()
          .from(securityGroups)
          .where(and(eq(securityGroups.vpcId, vpc.id), eq(securityGroups.name, NAME)))
      )[0],
    () =>
      createSecurityGroup(
        projectId,
        {
          vpcId: vpc.id,
          name: NAME,
          description: 'SSH and ping from anywhere, everything inside the subnet',
          ingress: [
            { protocol: 'tcp', ports: '22', cidrBlock: '0.0.0.0/0', description: 'SSH' },
            { protocol: 'icmp', cidrBlock: '0.0.0.0/0', description: 'Ping' },
            { protocol: 'all', cidrBlock: formatCidr(parseCidr(subnet.cidrBlock)!), description: 'Everything in the subnet' },
          ],
        },
        actor,
      ),
  )
  return { vpcId: vpc.id, subnetId: subnet.id, securityGroupId: group.id }
}

/** Whether the subnet and every group are made in Incus, so a NIC can use them. */
export async function networkReady(projectId: string, subnetId: string, securityGroupIds: string[]) {
  const [subnet] = await db
    .select({ status: subnets.status })
    .from(subnets)
    .where(and(eq(subnets.projectId, projectId), eq(subnets.id, subnetId)))
  if (subnet?.status !== 'available') return false
  for (const id of securityGroupIds) {
    const [group] = await db
      .select({ status: securityGroups.status })
      .from(securityGroups)
      .where(and(eq(securityGroups.projectId, projectId), eq(securityGroups.id, id)))
    if (group?.status !== 'available') return false
  }
  return true
}
