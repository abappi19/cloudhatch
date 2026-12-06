import { resolveAddress, findInstance } from '@cloudhatch/feature-instances'
import { allocateElasticIp, associateElasticIp, disassociateElasticIp, listElasticIps, releaseElasticIp } from '@cloudhatch/feature-vpcs'
import type { Action, Caller } from '../types/caller.type'
import { type Params, list } from '../utils/query.util'
import { Ec2Error, ec2Call } from '../utils/xml.util'

type Address = Awaited<ReturnType<typeof listElasticIps>>[number]

// EC2 names an association apart from its allocation; ours is the allocation's ID with the other prefix.
const associationId = (allocationId: string) => allocationId.replace(/^eipalloc-/, 'eipassoc-')

/** The address a request names by `AllocationId`, `AssociationId` or `PublicIp`. */
async function address({ projectId }: Caller, params: Params) {
  const found = (await listElasticIps(projectId)).find(
    (a) => a.id === params.AllocationId || (params.AssociationId && associationId(a.id) === params.AssociationId) || a.address === params.PublicIp,
  )
  if (!found)
    throw new Ec2Error('InvalidAllocationID.NotFound', `The address '${params.AllocationId ?? params.AssociationId ?? params.PublicIp}' does not exist`)
  return found
}

const item = (a: Address) => ({
  publicIp: a.address,
  allocationId: a.id,
  domain: 'vpc',
  instanceId: a.instanceId ?? undefined,
  associationId: a.status === 'allocated' ? undefined : associationId(a.id),
  privateIpAddress: a.privateAddress ?? undefined,
})

export const addressActions: Record<string, Action> = {
  async AllocateAddress({ projectId, actor }, params) {
    // Without Address, the next free one in the cluster's public range (CLOUDHATCH_OVN_PUBLIC_RANGE); a
    // cluster without a range answers 400 asking for one.
    const allocated = await ec2Call(allocateElasticIp(projectId, params.Address || undefined, actor), {
      400: params.Address ? 'InvalidParameterValue' : 'AddressLimitExceeded',
      403: 'AddressLimitExceeded',
      409: 'InvalidAddress.InUse',
    })
    return { publicIp: allocated.address, allocationId: allocated.id, domain: 'vpc' }
  },
  async ReleaseAddress(caller, params) {
    await ec2Call(releaseElasticIp(caller.projectId, (await address(caller, params)).id, caller.actor), { 409: 'InvalidIPAddress.InUse' })
    return { return: true }
  },
  async AssociateAddress(caller, params) {
    const eip = await address(caller, params)
    const instance = params.InstanceId ? await findInstance(caller.projectId, params.InstanceId) : undefined
    if (!instance) throw new Ec2Error('InvalidInstanceID.NotFound', `The instance ID '${params.InstanceId}' does not exist`)
    if (!instance.subnetId) throw new Ec2Error('InvalidInstanceID', `The instance '${instance.id}' is in no subnet`)
    const privateAddress = await resolveAddress(caller.projectId, instance.id).catch(() => {
      throw new Ec2Error('IncorrectInstanceState', `The instance '${instance.id}' has no private address yet`)
    })
    await ec2Call(associateElasticIp(caller.projectId, eip.id, { subnetId: instance.subnetId, privateAddress, instanceId: instance.id }, caller.actor), {
      409: 'Resource.AlreadyAssociated',
    })
    return { return: true, associationId: associationId(eip.id) }
  },
  async DisassociateAddress(caller, params) {
    await ec2Call(disassociateElasticIp(caller.projectId, (await address(caller, params)).id, caller.actor), { 409: 'InvalidAssociationID.NotFound' })
    return { return: true }
  },
  async DescribeAddresses({ projectId }, params) {
    const ids = list(params, 'AllocationId')
    const ips = list(params, 'PublicIp')
    const all = await listElasticIps(projectId)
    const missing = [...ids.filter((id) => !all.some((a) => a.id === id)), ...ips.filter((ip) => !all.some((a) => a.address === ip))]
    if (missing.length) throw new Ec2Error('InvalidAllocationID.NotFound', `The addresses '${missing.join(', ')}' do not exist`)
    return { addressesSet: all.filter((a) => (!ids.length && !ips.length) || ids.includes(a.id) || ips.includes(a.address)).map(item) }
  },
}
