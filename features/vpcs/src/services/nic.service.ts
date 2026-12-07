import { status } from 'elysia'
import { networkName } from '../consts/network.const'
import { liveSecurityGroup } from './security-groups/security-group.service'
import { getSubnet } from './vpcs/subnet.service'

/**
 * The Incus NIC device that puts an instance in a subnet, behind its security groups, for the instance's
 * `devices` (`{ eth0: await nicDevice(…) }`). With groups attached, Incus rejects what none of them allows.
 */
export async function nicDevice(projectId: string, { subnetId, securityGroupIds = [] }: { subnetId: string; securityGroupIds?: string[] }) {
  const subnet = await getSubnet(projectId, subnetId)
  if (subnet.status !== 'available') throw status(409, `Subnet ${subnetId} is ${subnet.status}.`)
  for (const id of securityGroupIds) {
    const group = await liveSecurityGroup(projectId, id)
    if (group.vpcId !== subnet.vpcId) throw status(400, `Security group ${id} is in another VPC.`)
  }
  return { type: 'nic', network: networkName(subnetId), ...(securityGroupIds.length ? { 'security.acls': securityGroupIds.join(',') } : {}) }
}
