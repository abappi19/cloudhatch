import type { ComponentType } from 'react'
import { CreateAccessKeyScreen } from './create-access-key.screen'
import { CreateAlarmScreen } from './create-alarm.screen'
import { CreateBucketScreen } from './create-bucket.screen'
import { CreateDnsZoneScreen } from './create-dns-zone.screen'
import { CreateElasticIpScreen } from './create-elastic-ip.screen'
import { CreateKeyPairScreen } from './create-key-pair.screen'
import { CreateLoadBalancerScreen } from './create-load-balancer.screen'
import { CreateManagedServiceScreen } from './create-managed-service.screen'
import { CreateScheduleScreen } from './create-schedule.screen'
import { CreateSecretScreen } from './create-secret.screen'
import { CreateSecurityGroupScreen } from './create-security-group.screen'
import { CreateSiteScreen } from './create-site.screen'
import { CreateStackScreen } from './create-stack.screen'
import { CreateSnapshotScreen } from './create-snapshot.screen'
import { CreateSubnetScreen } from './create-subnet.screen'
import { CreateTargetGroupScreen } from './create-target-group.screen'
import { CreateUserScreen } from './create-user.screen'
import { CreateVolumeScreen } from './create-volume.screen'
import { CreateVpcScreen } from './create-vpc.screen'
import { NotFoundScreen } from './not-found.screen'

// Each service's create wizard, at /<kind>/new. Instances have their own launch wizard.
const CREATE: Record<string, ComponentType> = {
  volumes: CreateVolumeScreen,
  buckets: CreateBucketScreen,
  vpcs: CreateVpcScreen,
  subnets: CreateSubnetScreen,
  'security-groups': CreateSecurityGroupScreen,
  'elastic-ips': CreateElasticIpScreen,
  'target-groups': CreateTargetGroupScreen,
  'load-balancers': CreateLoadBalancerScreen,
  postgres: () => <CreateManagedServiceScreen kind="postgres" />,
  valkey: () => <CreateManagedServiceScreen kind="valkey" />,
  queues: () => <CreateManagedServiceScreen kind="queues" />,
  alarms: CreateAlarmScreen,
  snapshots: () => <CreateSnapshotScreen kind="snapshots" />,
  'instance-snapshots': () => <CreateSnapshotScreen kind="instance-snapshots" />,
  'dns-zones': CreateDnsZoneScreen,
  secrets: CreateSecretScreen,
  schedules: CreateScheduleScreen,
  sites: CreateSiteScreen,
  stacks: CreateStackScreen,
  // Container registries: the API refuses them for now, so there is no wizard (`registries` stays in ENGINE for later).

  'access-keys': CreateAccessKeyScreen,
  users: CreateUserScreen,
  'key-pairs': CreateKeyPairScreen,
}

export const canCreate = (kind: string) => kind in CREATE

export function CreateScreen({ kind }: { kind: string }) {
  const Screen = CREATE[kind] ?? NotFoundScreen
  return <Screen />
}
