import { type InstanceState, findInstance, launchInstance, listInstances, requestAction } from '@cloudhatch/feature-instances'
import { listKeyPairs } from '@cloudhatch/feature-keypairs'
import { ZONE } from '@cloudhatch/core/utils/arn'
import { ec2States } from '../consts/ec2.const'
import { rootVolumeId } from './volumes.service'
import type { Action, Caller } from '../types/caller.type'
import { filters, list, tag } from '../utils/query.util'
import { Ec2Error } from '../utils/xml.util'

type Instance = Awaited<ReturnType<typeof listInstances>>[number]

const MAX_COUNT = 20

const keyNames = async (projectId: string) => new Map((await listKeyPairs(projectId)).map((key) => [key.id, key.name]))

const item = (instance: Instance, keys: Map<string, string>) => ({
  instanceId: instance.id,
  imageId: instance.imageId,
  instanceState: ec2States[instance.state],
  keyName: instance.keyPairId ? keys.get(instance.keyPairId) : undefined,
  amiLaunchIndex: 0,
  instanceType: instance.instanceType,
  launchTime: instance.createdAt.toISOString(),
  subnetId: instance.subnetId ?? undefined,
  groupSet: instance.securityGroupIds.map((groupId) => ({ groupId })),
  placement: { availabilityZone: ZONE },
  rootDeviceName: '/dev/sda1',
  blockDeviceMapping: [{ deviceName: '/dev/sda1', ebs: { volumeId: rootVolumeId(instance.id), status: 'attached' } }],
  tagSet: [{ key: 'Name', value: instance.name }],
})

// The reason launchInstance gives, as EC2's error code.
const launchError = (message: string) => {
  const code = message.startsWith('There is no key pair')
    ? 'InvalidKeyPair.NotFound'
    : message.startsWith('Image')
      ? 'InvalidAMIID.NotFound'
      : message.includes('quota')
        ? message.includes('vcpus')
          ? 'VcpuLimitExceeded'
          : 'InstanceLimitExceeded'
        : 'InvalidParameterValue'
  return new Ec2Error(code, message)
}

const runInstances: Action = async ({ projectId, actor }, params) => {
  const min = Number(params.MinCount ?? 1)
  const max = Number(params.MaxCount ?? 1)
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > MAX_COUNT)
    throw new Ec2Error('InvalidParameterValue', `MinCount and MaxCount must be whole numbers with 1 ≤ MinCount ≤ MaxCount ≤ ${MAX_COUNT}`)
  const { ImageId: imageId, InstanceType: instanceType } = params
  if (!imageId || !instanceType) throw new Ec2Error('MissingParameter', 'ImageId and InstanceType are required')
  let keyPairId: string | undefined
  if (params.KeyName) {
    keyPairId = (await listKeyPairs(projectId)).find((key) => key.name === params.KeyName)?.id
    if (!keyPairId) throw new Ec2Error('InvalidKeyPair.NotFound', `The key pair '${params.KeyName}' does not exist`)
  }
  const launch = {
    name: tag(params, 'instance', 'Name') ?? imageId,
    kind: 'vm' as const,
    instanceType,
    imageId,
    keyPairId,
    userData: params.UserData ? Buffer.from(params.UserData, 'base64').toString() : undefined,
    subnetId: params.SubnetId,
    securityGroupIds: list(params, 'SecurityGroupId'),
  }
  const launched: Instance[] = []
  for (let i = 0; i < max; i++) {
    // One token per instance, so a retried request gets back the same instances.
    const result = await launchInstance(projectId, { ...launch, clientToken: params.ClientToken ? `${params.ClientToken}#${i}` : undefined }, actor)
    if ('error' in result) {
      // As EC2 does: past MinCount, launch as many as fit; short of it, launch none.
      if (launched.length >= min) break
      for (const instance of launched) await requestAction(projectId, instance.id, 'terminate', actor)
      throw launchError(String(result.error))
    }
    launched.push(result.instance)
  }
  const keys = await keyNames(projectId)
  return {
    reservationId: `r-${launched[0]!.id.slice(2)}`,
    ownerId: projectId,
    groupSet: [],
    instancesSet: launched.map((instance, i) => ({ ...item(instance, keys), amiLaunchIndex: i })),
  }
}

const describeInstances: Action = async ({ projectId }, params) => {
  const ids = list(params, 'InstanceId')
  const { 'instance-id': idFilter, 'instance-state-name': stateFilter } = filters(params)
  const all = await listInstances(projectId)
  const missing = ids.filter((id) => !all.some((instance) => instance.id === id))
  if (missing.length) throw new Ec2Error('InvalidInstanceID.NotFound', `The instance IDs '${missing.join(', ')}' do not exist`)
  const shown = all.filter(
    (instance) =>
      (!ids.length || ids.includes(instance.id)) &&
      (!idFilter || idFilter.includes(instance.id)) &&
      (!stateFilter || stateFilter.includes(ec2States[instance.state].name)),
  )
  const keys = await keyNames(projectId)
  // One reservation per instance: the launch that grouped them isn't kept.
  return {
    reservationSet: shown.map((instance) => ({
      reservationId: `r-${instance.id.slice(2)}`,
      ownerId: projectId,
      groupSet: [],
      instancesSet: [item(instance, keys)],
    })),
  }
}

// What each action leaves alone, as EC2 does: starting a running instance or stopping a stopped one is no error.
const already: Record<'start' | 'stop' | 'reboot' | 'terminate', InstanceState[]> = {
  start: ['pending', 'running'],
  stop: ['stopping', 'stopped'],
  reboot: [],
  terminate: ['shutting-down', 'terminated'],
}

async function change({ projectId, actor }: Caller, params: Record<string, string>, action: keyof typeof already) {
  const ids = list(params, 'InstanceId')
  if (!ids.length) throw new Ec2Error('MissingParameter', 'InstanceId is required')
  const before = await Promise.all(ids.map((id) => findInstance(projectId, id)))
  const missing = ids.filter((_, i) => !before[i])
  if (missing.length) throw new Ec2Error('InvalidInstanceID.NotFound', `The instance IDs '${missing.join(', ')}' do not exist`)
  const changes = []
  for (const instance of before as Instance[]) {
    if (!(await requestAction(projectId, instance.id, action, actor)) && !already[action].includes(instance.state))
      throw new Ec2Error('IncorrectInstanceState', `The instance '${instance.id}' is ${instance.state} and cannot ${action}`)
    const now = (await findInstance(projectId, instance.id))!
    changes.push({ instanceId: instance.id, currentState: ec2States[now.state], previousState: ec2States[instance.state] })
  }
  return changes
}

export const instanceActions: Record<string, Action> = {
  RunInstances: runInstances,
  DescribeInstances: describeInstances,
  StartInstances: async (caller, params) => ({ instancesSet: await change(caller, params, 'start') }),
  StopInstances: async (caller, params) => ({ instancesSet: await change(caller, params, 'stop') }),
  TerminateInstances: async (caller, params) => ({ instancesSet: await change(caller, params, 'terminate') }),
  RebootInstances: async (caller, params) => {
    await change(caller, params, 'reboot')
    return { return: true }
  },
}
