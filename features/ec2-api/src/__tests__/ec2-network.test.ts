import {
  AllocateAddressCommand,
  AssociateAddressCommand,
  AttachVolumeCommand,
  AuthorizeSecurityGroupIngressCommand,
  CreateSecurityGroupCommand,
  CreateVolumeCommand,
  DeleteSecurityGroupCommand,
  DeleteVolumeCommand,
  DescribeAddressesCommand,
  DescribeInstancesCommand,
  DescribeSecurityGroupsCommand,
  DescribeVolumesCommand,
  DetachVolumeCommand,
  DisassociateAddressCommand,
  ModifyVolumeCommand,
  ReleaseAddressCommand,
  RevokeSecurityGroupIngressCommand,
  RunInstancesCommand,
  type _InstanceType,
} from '@aws-sdk/client-ec2'
import { expect, test, vi } from 'vitest'
import { ec2Server, errorOf } from './fixtures'

// Security groups, volumes and elastic IPs through the stock AWS SDK EC2 client, on a VPC made through the REST API.
const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-ec2-network-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async () => {
  const { incus } = await import('@cloudhatch/incus')
  return { incusFor: (project?: string) => incus({ socket, project }), removalChecks: [] }
})
const { client, fake, rest, runJobs } = await ec2Server(socket)
const ec2 = await client('editor')

const vpc = await rest('POST', '/vpcs', { name: 'main', cidrBlock: '10.0.0.0/16' })
const subnet = await rest('POST', `/vpcs/${vpc.id}/subnets`, { name: 'web', cidrBlock: '10.0.0.0/24' })
await runJobs()

test('creates a security group, changes its rules, launches an instance behind it, and deletes another', async () => {
  const { GroupId } = await ec2.send(new CreateSecurityGroupCommand({ GroupName: 'web', Description: 'Web servers', VpcId: vpc.id }))
  expect(await errorOf(ec2.send(new CreateSecurityGroupCommand({ GroupName: 'web', Description: 'Again', VpcId: vpc.id })))).toBe('InvalidGroup.Duplicate')
  const https = { IpProtocol: 'tcp', FromPort: 443, ToPort: 443, IpRanges: [{ CidrIp: '0.0.0.0/0', Description: 'HTTPS' }] }
  const ssh = { IpProtocol: 'tcp', FromPort: 22, ToPort: 22, IpRanges: [{ CidrIp: '10.0.0.0/16' }] }
  await ec2.send(new AuthorizeSecurityGroupIngressCommand({ GroupId, IpPermissions: [https, ssh] }))
  await ec2.send(new RevokeSecurityGroupIngressCommand({ GroupId, IpPermissions: [ssh] }))
  await runJobs()

  const [group] = (await ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: [GroupId!] }))).SecurityGroups!
  expect(group).toMatchObject({ GroupName: 'web', Description: 'Web servers', VpcId: vpc.id })
  expect(group!.IpPermissions).toEqual([{ IpProtocol: 'tcp', FromPort: 443, ToPort: 443, IpRanges: [{ CidrIp: '0.0.0.0/0', Description: 'HTTPS' }] }])
  expect(group!.IpPermissionsEgress).toEqual([{ IpProtocol: '-1', IpRanges: [{ CidrIp: '0.0.0.0/0' }] }])

  const run = await ec2.send(
    new RunInstancesCommand({
      ImageId: 'debian-12',
      InstanceType: 't2.small' as _InstanceType,
      MinCount: 1,
      MaxCount: 1,
      SubnetId: subnet.id,
      SecurityGroupIds: [GroupId!],
    }),
  )
  await runJobs()
  const [instance] = (await ec2.send(new DescribeInstancesCommand({ InstanceIds: [run.Instances![0]!.InstanceId!] }))).Reservations![0]!.Instances!
  expect(instance).toMatchObject({ SubnetId: subnet.id, SecurityGroups: [{ GroupId }], State: { Name: 'running' } })

  const other = await ec2.send(new CreateSecurityGroupCommand({ GroupName: 'spare', Description: 'Unused', VpcId: vpc.id }))
  await ec2.send(new DeleteSecurityGroupCommand({ GroupId: other.GroupId }))
  await runJobs()
  expect(await errorOf(ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: [other.GroupId!] })))).toBe('InvalidGroup.NotFound')
})

test('a tcp permission from port 0 to 65535 is every port, and reads back the same way', async () => {
  const { GroupId } = await ec2.send(new CreateSecurityGroupCommand({ GroupName: 'all-tcp', Description: 'Every TCP port', VpcId: vpc.id }))
  const every = { IpProtocol: 'tcp', FromPort: 0, ToPort: 65535, IpRanges: [{ CidrIp: '10.0.0.0/16' }] }
  await ec2.send(new AuthorizeSecurityGroupIngressCommand({ GroupId, IpPermissions: [every] }))
  const [group] = (await ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: [GroupId!] }))).SecurityGroups!
  expect(group!.IpPermissions).toEqual([every])
  await ec2.send(new RevokeSecurityGroupIngressCommand({ GroupId, IpPermissions: [every] }))
  expect((await ec2.send(new DescribeSecurityGroupsCommand({ GroupIds: [GroupId!] }))).SecurityGroups![0]!.IpPermissions).toEqual([])
})

test('allocates an elastic IP, associates it with an instance and releases it', async () => {
  const run = await ec2.send(
    new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: 't2.small' as _InstanceType, MinCount: 1, MaxCount: 1, SubnetId: subnet.id }),
  )
  const instanceId = run.Instances![0]!.InstanceId!
  await runJobs()
  expect(await errorOf(ec2.send(new AllocateAddressCommand({})))).toBe('AddressLimitExceeded') // no public range here
  const { AllocationId, PublicIp } = await ec2.send(new AllocateAddressCommand({ Address: '203.0.113.10' }))
  expect(PublicIp).toBe('203.0.113.10')
  const { AssociationId } = await ec2.send(new AssociateAddressCommand({ AllocationId, InstanceId: instanceId }))
  await runJobs()

  const [address] = (await ec2.send(new DescribeAddressesCommand({ AllocationIds: [AllocationId!] }))).Addresses!
  expect(address).toMatchObject({ PublicIp, InstanceId: instanceId, AssociationId, Domain: 'vpc', PrivateIpAddress: expect.stringMatching(/^10\.0\.0\./) })
  expect(await errorOf(ec2.send(new ReleaseAddressCommand({ AllocationId })))).toBe('InvalidIPAddress.InUse')
  await ec2.send(new DisassociateAddressCommand({ AssociationId }))
  await runJobs()
  await ec2.send(new ReleaseAddressCommand({ AllocationId }))
  expect((await ec2.send(new DescribeAddressesCommand({}))).Addresses).toEqual([])
})

test('creates a volume, attaches it to an instance, detaches and deletes it', async () => {
  const run = await ec2.send(new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: 't2.small' as _InstanceType, MinCount: 1, MaxCount: 1 }))
  const instanceId = run.Instances![0]!.InstanceId!
  await runJobs()
  const created = await ec2.send(
    new CreateVolumeCommand({ Size: 20, AvailabilityZone: 'local-a', TagSpecifications: [{ ResourceType: 'volume', Tags: [{ Key: 'Name', Value: 'data' }] }] }),
  )
  expect(created).toMatchObject({ Size: 20, State: 'creating', AvailabilityZone: 'local-a' })
  await runJobs()
  const VolumeId = created.VolumeId!

  expect(await ec2.send(new AttachVolumeCommand({ VolumeId, InstanceId: instanceId, Device: '/dev/sdf' }))).toMatchObject({
    State: 'attaching',
    InstanceId: instanceId,
  })
  await runJobs()
  const [attached] = (await ec2.send(new DescribeVolumesCommand({ VolumeIds: [VolumeId] }))).Volumes!
  expect(attached).toMatchObject({ State: 'in-use', Attachments: [{ InstanceId: instanceId, State: 'attached' }], Tags: [{ Key: 'Name', Value: 'data' }] })
  expect(await errorOf(ec2.send(new DeleteVolumeCommand({ VolumeId })))).toBe('VolumeInUse')

  expect(await ec2.send(new ModifyVolumeCommand({ VolumeId, Size: 30 }))).toMatchObject({ VolumeModification: { TargetSize: 30, OriginalSize: 20 } })
  await runJobs()
  expect((await ec2.send(new DescribeVolumesCommand({ VolumeIds: [VolumeId] }))).Volumes![0]!.Size).toBe(30)

  // The root disk is a volume too, by the ID DescribeInstances gives it.
  const [described] = (await ec2.send(new DescribeInstancesCommand({ InstanceIds: [instanceId] }))).Reservations![0]!.Instances!
  const root = described!.BlockDeviceMappings![0]!.Ebs!.VolumeId!
  await ec2.send(new ModifyVolumeCommand({ VolumeId: root, Size: 40 }))
  await runJobs()
  expect(fake.instances.get(instanceId)?.devices).toMatchObject({ root: { size: '40GiB' } })

  await ec2.send(new DetachVolumeCommand({ VolumeId }))
  await runJobs()
  await ec2.send(new DeleteVolumeCommand({ VolumeId }))
  await runJobs()
  expect(await errorOf(ec2.send(new DescribeVolumesCommand({ VolumeIds: [VolumeId] })))).toBe('InvalidVolume.NotFound')
})
