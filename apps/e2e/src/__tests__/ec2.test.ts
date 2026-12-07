import {
  CreateKeyPairCommand,
  DescribeInstancesCommand,
  EC2Client,
  RunInstancesCommand,
  TerminateInstancesCommand,
  type _InstanceType,
} from '@aws-sdk/client-ec2'
import { expect, test } from 'vitest'
import { signedIn, startStack, until } from './stack'

const stack = await startStack()
const { api, project } = await signedIn(stack)

test('the AWS SDK runs, describes and terminates an instance through /ec2', async () => {
  const key = (await api('POST', '/v1/iam/access-keys', { name: 'sdk' })).body
  const ec2 = new EC2Client({ region: project.id, endpoint: `${stack.url}/ec2`, credentials: { accessKeyId: key.id, secretAccessKey: key.secret } })
  await ec2.send(new CreateKeyPairCommand({ KeyName: 'deploy' }))
  const run = await ec2.send(
    new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: 't2.small' as _InstanceType, KeyName: 'deploy', MinCount: 1, MaxCount: 1 }),
  )
  const InstanceIds = [run.Instances![0]!.InstanceId!]
  const state = async () => (await ec2.send(new DescribeInstancesCommand({ InstanceIds }))).Reservations![0]!.Instances![0]!.State!.Name
  await until(async () => (await state()) === 'running', 'the instance to run')
  await ec2.send(new TerminateInstancesCommand({ InstanceIds }))
  await until(async () => (await state()) === 'terminated', 'the instance to terminate')
  expect(stack.incus.instances.has(InstanceIds[0]!)).toBe(false)
})
