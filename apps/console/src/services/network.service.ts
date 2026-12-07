import { inProject } from '../queries/resource.query'
import type { CreateElasticIpValues } from '../schemas/create-elastic-ip.schema'
import type { CreateLoadBalancerValues } from '../schemas/create-load-balancer.schema'
import type { CreateSecurityGroupValues } from '../schemas/create-security-group.schema'
import type { CreateSubnetValues } from '../schemas/create-subnet.schema'
import type { CreateTargetGroupValues } from '../schemas/create-target-group.schema'
import type { CreateVpcValues } from '../schemas/create-vpc.schema'
import { ok } from './api.service'

export const createVpc = (project: string, v: CreateVpcValues) => ok(inProject(project).vpcs.post(v))

export const createSubnet = (project: string, { vpcId, ...v }: CreateSubnetValues) => ok(inProject(project).vpcs({ vpc: vpcId }).subnets.post(v))

// An empty ports field means every port; the API leaves `ports` out for that.
export const createSecurityGroup = (project: string, { ingress, ...v }: CreateSecurityGroupValues) =>
  ok(
    inProject(project)['security-groups'].post({
      ...v,
      ingress: ingress.map(({ ports, description, ...r }) => ({ ...r, ...(ports && { ports }), ...(description && { description }) })),
    }),
  )

export const createElasticIp = (project: string, v: CreateElasticIpValues) => ok(inProject(project)['elastic-ips'].post(v))

export const createTargetGroup = (project: string, { healthPath, ...v }: CreateTargetGroupValues) =>
  ok(inProject(project)['target-groups'].post({ ...v, ...(v.protocol === 'http' && healthPath && { healthCheck: { path: healthPath } }) }))

/** A load balancer with its one listener; more listeners are added on its page. */
export const createLoadBalancer = (project: string, { protocol, port, targetGroupId, certificate, ...v }: CreateLoadBalancerValues) =>
  ok(
    inProject(project)['load-balancers'].post({
      ...v,
      listeners: [{ protocol, port, targetGroupId, ...(protocol === 'https' && certificate && { certificate }) }],
    }),
  )

export type Rule = { protocol: 'tcp' | 'udp' | 'icmp' | 'all'; ports?: string; cidrBlock: string; description?: string }

/** Replaces a security group's rules; its job rewrites the ACL on every instance it guards. */
export const setSecurityGroupRules = (project: string, group: string, rules: { ingress: Rule[]; egress: Rule[] }) =>
  ok(inProject(project)['security-groups']({ group }).put(rules))
