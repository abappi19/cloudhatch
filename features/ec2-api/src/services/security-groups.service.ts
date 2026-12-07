import { type SecurityGroupRule, createSecurityGroup, deleteSecurityGroup, listSecurityGroups, setRules } from '@cloudhatch/feature-vpcs'
import type { Action, Caller } from '../types/caller.type'
import { type Params, list } from '../utils/query.util'
import { Ec2Error, ec2Call } from '../utils/xml.util'

type Group = Awaited<ReturnType<typeof listSecurityGroups>>[number]

// One EC2 permission per rule: protocol, port range and the CIDR it allows. A tcp or udp rule without ports is
// every port, which EC2 writes as 0 to 65535.
const permission = (rule: SecurityGroupRule) => {
  const every = !rule.ports && (rule.protocol === 'tcp' || rule.protocol === 'udp')
  const [from, to] = (every ? '0-65535' : (rule.ports ?? '')).split('-')
  return {
    ipProtocol: rule.protocol === 'all' ? '-1' : rule.protocol,
    fromPort: from || undefined,
    toPort: to || from || undefined,
    ipRanges: [{ cidrIp: rule.cidrBlock, description: rule.description }],
  }
}

/** `IpPermissions.N` as our rules: one per CIDR in each permission. */
function rules(params: Params) {
  const found: SecurityGroupRule[] = []
  for (let n = 1; params[`IpPermissions.${n}.IpProtocol`]; n++) {
    const protocol = params[`IpPermissions.${n}.IpProtocol`]!
    const from = params[`IpPermissions.${n}.FromPort`]
    const to = params[`IpPermissions.${n}.ToPort`]
    // 0 to 65535 is every port, as a rule without ports.
    const ports =
      protocol === 'tcp' || protocol === 'udp' ? (from === '0' && to === '65535' ? undefined : from === to || !to ? from : `${from}-${to}`) : undefined
    for (let m = 1; params[`IpPermissions.${n}.IpRanges.${m}.CidrIp`]; m++)
      found.push({
        protocol: protocol === '-1' ? 'all' : (protocol as SecurityGroupRule['protocol']),
        ...(ports ? { ports } : {}),
        cidrBlock: params[`IpPermissions.${n}.IpRanges.${m}.CidrIp`]!,
        ...(params[`IpPermissions.${n}.IpRanges.${m}.Description`] ? { description: params[`IpPermissions.${n}.IpRanges.${m}.Description`] } : {}),
      })
  }
  if (!found.length) throw new Ec2Error('MissingParameter', 'IpPermissions with an IpProtocol and an IpRanges CidrIp are required')
  return found
}

const same = (a: SecurityGroupRule, b: SecurityGroupRule) => a.protocol === b.protocol && (a.ports ?? '') === (b.ports ?? '') && a.cidrBlock === b.cidrBlock

/** The group a request names by `GroupId`, or by `GroupName`. */
async function group({ projectId }: Caller, params: Params) {
  const found = (await listSecurityGroups(projectId)).find((g) => (params.GroupId ? g.id === params.GroupId : g.name === params.GroupName))
  if (!found) throw new Ec2Error('InvalidGroup.NotFound', `The security group '${params.GroupId ?? params.GroupName}' does not exist`)
  return found
}

/** Adds (authorize) or removes (revoke) the request's rules in one direction of the group. */
const changeRules =
  (direction: 'ingress' | 'egress', add: boolean): Action =>
  async (caller, params) => {
    const g = await group(caller, params)
    const asked = rules(params)
    const now = g[direction]
    const next = add ? [...now, ...asked.filter((r) => !now.some((n) => same(n, r)))] : now.filter((n) => !asked.some((r) => same(n, r)))
    await ec2Call(setRules(caller.projectId, g.id, { ingress: g.ingress, egress: g.egress, [direction]: next }, caller.actor))
    return { return: true }
  }

const item = (g: Group) => ({
  ownerId: g.projectId,
  groupId: g.id,
  groupName: g.name,
  groupDescription: g.description,
  vpcId: g.vpcId,
  ipPermissions: g.ingress.map(permission),
  ipPermissionsEgress: g.egress.map(permission),
})

export const securityGroupActions: Record<string, Action> = {
  async CreateSecurityGroup({ projectId, actor }, params) {
    if (!params.GroupName || !params.VpcId) throw new Ec2Error('MissingParameter', 'GroupName and VpcId are required')
    const created = await ec2Call(
      createSecurityGroup(projectId, { vpcId: params.VpcId, name: params.GroupName, description: params.GroupDescription }, actor),
      {
        404: 'InvalidVpcID.NotFound',
        409: 'InvalidGroup.Duplicate',
      },
    )
    return { return: true, groupId: created.id }
  },
  async DeleteSecurityGroup(caller, params) {
    await ec2Call(deleteSecurityGroup(caller.projectId, (await group(caller, params)).id, caller.actor), { 409: 'DependencyViolation' })
    return { return: true }
  },
  async DescribeSecurityGroups({ projectId }, params) {
    const ids = list(params, 'GroupId')
    const names = list(params, 'GroupName')
    const all = (await listSecurityGroups(projectId)).filter((g) => g.status !== 'deleting')
    const missing = [...ids.filter((id) => !all.some((g) => g.id === id)), ...names.filter((n) => !all.some((g) => g.name === n))]
    if (missing.length) throw new Ec2Error('InvalidGroup.NotFound', `The security groups '${missing.join(', ')}' do not exist`)
    return { securityGroupInfo: all.filter((g) => (!ids.length && !names.length) || ids.includes(g.id) || names.includes(g.name)).map(item) }
  },
  AuthorizeSecurityGroupIngress: changeRules('ingress', true),
  RevokeSecurityGroupIngress: changeRules('ingress', false),
  AuthorizeSecurityGroupEgress: changeRules('egress', true),
  RevokeSecurityGroupEgress: changeRules('egress', false),
}
