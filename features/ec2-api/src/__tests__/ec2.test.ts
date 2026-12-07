import {
  CreateKeyPairCommand,
  DescribeImagesCommand,
  DescribeInstanceTypesCommand,
  DescribeInstancesCommand,
  DescribeKeyPairsCommand,
  ImportKeyPairCommand,
  RebootInstancesCommand,
  RunInstancesCommand,
  StartInstancesCommand,
  StopInstancesCommand,
  TerminateInstancesCommand,
  type _InstanceType,
} from '@aws-sdk/client-ec2'
import { afterEach, expect, test, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { checkQuota } from '@cloudhatch/feature-projects'
import { ec2Server, errorOf } from './fixtures'

// The stock AWS SDK EC2 client against the API on a real port, every node's Incus a fake.
const socket = vi.hoisted(() => `${process.env.TMPDIR ?? '/tmp'}/cloudhatch-ec2-${process.pid}.sock`)
vi.mock('@cloudhatch/feature-nodes', async () => {
  const { incus } = await import('@cloudhatch/incus')
  return { incusFor: (project?: string) => incus({ socket, project }), removalChecks: [] }
})
const server = await ec2Server(socket)
const { fake, client, runJobs } = server
const ec2 = await client('editor')
afterEach(() => vi.useRealTimers())
// Our instance types aren't in the SDK's list of EC2's, which it types but doesn't check.
const size = (name: string) => name as _InstanceType

test('lists instance types and images', async () => {
  const types = await ec2.send(new DescribeInstanceTypesCommand({ InstanceTypes: [size('t2.small')] }))
  expect(types.InstanceTypes).toEqual([{ InstanceType: size('t2.small'), VCpuInfo: { DefaultVCpus: 1 }, MemoryInfo: { SizeInMiB: 2048 } }])
  const images = await ec2.send(new DescribeImagesCommand({ ImageIds: ['debian-12'] }))
  expect(images.Images).toEqual([{ ImageId: 'debian-12', Name: 'Debian 12', State: 'available', Public: true, ImageType: 'machine' }])
  expect(await errorOf(ec2.send(new DescribeImagesCommand({ ImageIds: ['ami-12345678'] })))).toBe('InvalidAMIID.NotFound')
})

test('creates, imports and lists key pairs', async () => {
  const created = await ec2.send(new CreateKeyPairCommand({ KeyName: 'deploy' }))
  expect(created.KeyMaterial).toContain('BEGIN OPENSSH PRIVATE KEY')
  expect(created.KeyPairId).toMatch(/^key-/)
  const publicKey = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIN4v0+U2BcZDn8NXRm15BMV1B6/++insHvnPbJGXj0oX user@host'
  const imported = await ec2.send(new ImportKeyPairCommand({ KeyName: 'laptop', PublicKeyMaterial: new TextEncoder().encode(publicKey) }))
  expect(imported.KeyFingerprint).toBe('SHA256:2shEhjpzUqbogwZTBlrKF7QiV0/AHab06wZXzn/zpXw')
  expect(await errorOf(ec2.send(new CreateKeyPairCommand({ KeyName: 'deploy' })))).toBe('InvalidKeyPair.Duplicate')
  const listed = await ec2.send(new DescribeKeyPairsCommand({}))
  expect(listed.KeyPairs?.map((k) => [k.KeyName, k.KeyType])).toEqual([
    ['deploy', 'ed25519'],
    ['laptop', 'ed25519'],
  ])
})

test('runs instances once per client token, then stops, starts, reboots and terminates them', async () => {
  const run = () =>
    ec2.send(
      new RunInstancesCommand({
        ImageId: 'debian-12',
        InstanceType: size('t2.small'),
        KeyName: 'deploy',
        MinCount: 2,
        MaxCount: 2,
        ClientToken: 'launch-1',
        UserData: btoa('#cloud-config\npackages: [nginx]\n'),
        TagSpecifications: [{ ResourceType: 'instance', Tags: [{ Key: 'Name', Value: 'web' }] }],
      }),
    )
  const first = await run()
  const ids = first.Instances!.map((i) => i.InstanceId!)
  expect(ids).toHaveLength(2)
  expect(first.Instances![0]).toMatchObject({ State: { Code: 0, Name: 'pending' }, InstanceType: size('t2.small'), KeyName: 'deploy', ImageId: 'debian-12' })
  expect((await run()).Instances!.map((i) => i.InstanceId)).toEqual(ids)
  await runJobs()
  expect(fake.instances.get(ids[0]!)?.config['cloud-init.user-data']).toBe('#cloud-config\npackages: [nginx]\n')

  const running = await ec2.send(new DescribeInstancesCommand({ Filters: [{ Name: 'instance-state-name', Values: ['running'] }] }))
  const described = running.Reservations!.flatMap((r) => r.Instances!)
  expect(described.map((i) => i.InstanceId).sort()).toEqual([...ids].sort())
  expect(described[0]!.Tags).toEqual([{ Key: 'Name', Value: 'web' }])
  expect(described[0]!.Placement).toEqual({ AvailabilityZone: 'local-a' })

  const stopped = await ec2.send(new StopInstancesCommand({ InstanceIds: ids }))
  expect(stopped.StoppingInstances![0]).toMatchObject({ PreviousState: { Name: 'running' }, CurrentState: { Name: 'stopping' } })
  await runJobs()
  await ec2.send(new StopInstancesCommand({ InstanceIds: ids })) // stopping a stopped instance is fine
  await ec2.send(new StartInstancesCommand({ InstanceIds: ids }))
  await runJobs()
  await ec2.send(new RebootInstancesCommand({ InstanceIds: [ids[0]!] }))
  await runJobs()
  expect(fake.instances.get(ids[0]!)?.status).toBe('Running')

  const terminating = await ec2.send(new TerminateInstancesCommand({ InstanceIds: ids }))
  expect(terminating.TerminatingInstances![0]!.CurrentState).toEqual({ Code: 32, Name: 'shutting-down' })
  await runJobs()
  const gone = await ec2.send(new DescribeInstancesCommand({ InstanceIds: ids }))
  expect(gone.Reservations!.map((r) => r.Instances![0]!.State!.Name)).toEqual(['terminated', 'terminated'])
  expect(await errorOf(ec2.send(new StartInstancesCommand({ InstanceIds: ids })))).toBe('IncorrectInstanceState')
})

test('past MinCount it launches as many as the quota allows, and short of it none', async () => {
  const { project } = server
  await checkQuota(project.id, 'instances', 0) // makes the quota's row
  const limit = (n: number | null) =>
    db.run(sql`UPDATE project_quotas SET "limit" = ${n === null ? null : sql`used + ${n}`} WHERE project_id = ${project.id} AND resource = 'instances'`)
  const live = async () =>
    (await ec2.send(new DescribeInstancesCommand({}))).Reservations!.flatMap((r) => r.Instances!).filter((i) => i.State!.Name !== 'terminated').length
  const run = (MinCount: number, MaxCount: number) =>
    ec2.send(new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: size('t2.small'), MinCount, MaxCount }))
  await limit(2)
  const before = await live()
  expect((await run(1, 3)).Instances).toHaveLength(2)
  await limit(1)
  expect(await errorOf(run(2, 2))).toBe('InstanceLimitExceeded')
  await runJobs()
  expect(await live()).toBe(before + 2) // the one launched before the second didn't fit is terminated
  await limit(null)
})

test('answers in EC2 error codes', async () => {
  expect(await errorOf(ec2.send(new DescribeInstancesCommand({ InstanceIds: ['i-00000000000000000'] })))).toBe('InvalidInstanceID.NotFound')
  expect(await errorOf(ec2.send(new RunInstancesCommand({ ImageId: 'ami-none', InstanceType: size('t2.small'), MinCount: 1, MaxCount: 1 })))).toBe(
    'InvalidAMIID.NotFound',
  )
  expect(await errorOf(ec2.send(new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: size('m5.large'), MinCount: 1, MaxCount: 1 })))).toBe(
    'InvalidParameterValue',
  )
})

test('a viewer may describe but not run, and another project refuses', async () => {
  const viewer = await client('viewer')
  expect((await viewer.send(new DescribeInstancesCommand({}))).Reservations).toBeDefined()
  expect(await errorOf(viewer.send(new RunInstancesCommand({ ImageId: 'debian-12', InstanceType: size('t2.small'), MinCount: 1, MaxCount: 1 })))).toBe(
    'UnauthorizedOperation',
  )
  const elsewhere = await client('editor', 'prj-00000000000000000')
  expect(await errorOf(elsewhere.send(new DescribeInstancesCommand({})))).toBe('UnauthorizedOperation')
})
