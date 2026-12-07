import { expect, test } from 'vitest'
import { call, type Stack, until } from './stack'

// A smoke test against a running cloudhatch with a real Incus on this machine (the `incus` CLI must work).
//   CLOUDHATCH_REAL_INCUS=1 CLOUDHATCH_URL=http://localhost:8080 CLOUDHATCH_USERNAME=admin CLOUDHATCH_PASSWORD=... bun run test:real
// It uses the API for everything and `incus` to look inside. Skipped otherwise. Each wait is at most 3 minutes.
const enabled = process.env.CLOUDHATCH_REAL_INCUS === '1' && Boolean(process.env.CLOUDHATCH_URL)
const WAIT = 180_000
// A small machine fits more with CLOUDHATCH_TEST_TYPE=t2.nano; CLOUDHATCH_TEST_VM=0 leaves the VM out where it has no room.
const TYPE = process.env.CLOUDHATCH_TEST_TYPE ?? 't2.small'

// The project's instances live in the Incus project named after it.
let incusProject = 'default'
const incus = (command: string, ...args: string[]) => {
  const run = Bun.spawnSync(['incus', command, '--project', incusProject, ...args])
  return { code: run.exitCode, out: run.stdout.toString() + run.stderr.toString() }
}
const inside = (id: string, ...cmd: string[]) => incus('exec', id, '--', ...cmd)

/** Runs `fn` as a named step, so a failure says which step it was. */
async function step<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    throw new Error(`Step failed: ${name}: ${(error as Error).message}`, { cause: error })
  }
}

test.skipIf(!enabled)('containers and a VM on real Incus: network, ping, security group, volume, elastic IP, cleanup', { timeout: 20 * 60_000 }, async () => {
  const stack = { url: process.env.CLOUDHATCH_URL!.replace(/\/$/, '') } as Stack
  const cookie = (
    await call(stack, 'POST', '/v1/iam/sessions', { body: { username: process.env.CLOUDHATCH_USERNAME ?? 'admin', password: process.env.CLOUDHATCH_PASSWORD } })
  ).headers
    .get('set-cookie')
    ?.split(';')[0]
  if (!cookie) throw new Error('Sign-in failed: check CLOUDHATCH_USERNAME and CLOUDHATCH_PASSWORD')
  const { token } = (await call(stack, 'POST', '/v1/iam/tokens', { cookie, body: { name: `real-incus-${Date.now()}` } })).body as { token: string }
  const api = (method: string, path: string, body?: unknown) => call(stack, method, path, { token, body })
  const org = (await api('POST', '/v1/orgs', { name: `real-${Date.now() % 100000}` })).body as { id: string }
  const project = (await api('POST', `/v1/orgs/${org.id}/projects`, { name: 'smoke' })).body as { id: string }
  const inProject = (method: string, path: string, body?: unknown) => api(method, `/v1/projects/${project.id}${path}`, body)
  incusProject = project.id
  const waitFor = (path: string, done: (body: any) => boolean, what: string) =>
    until(
      async () => {
        const { body } = await inProject('GET', path)
        return done(body) && body
      },
      what,
      WAIT,
    )

  const nodes = (await api('GET', '/v1/nodes')).body as { status: string; kvm?: boolean }[]
  const kvm = process.env.CLOUDHATCH_TEST_VM !== '0' && nodes.some((n) => n.status === 'ready' && n.kvm)
  const ids: string[] = []
  try {
    const { vpc, subnet, group } = await step('create the VPC, subnet and security group', async () => {
      const vpc = (await inProject('POST', '/vpcs', { name: 'smoke', cidrBlock: '10.88.0.0/16' })).body
      const subnet = (await inProject('POST', `/vpcs/${vpc.id}/subnets`, { name: 'a', cidrBlock: '10.88.1.0/24' })).body
      await waitFor(`/vpcs/${vpc.id}/subnets/${subnet.id}`, (s) => s.status === 'available', 'the subnet')
      const ingress = [
        { protocol: 'tcp', ports: '22', cidrBlock: '10.88.1.0/24' },
        { protocol: 'icmp', cidrBlock: '10.88.1.0/24' },
      ]
      const group = (await inProject('POST', '/security-groups', { vpcId: vpc.id, name: 'smoke', ingress })).body
      await waitFor(`/security-groups/${group.id}`, (g) => g.status === 'available', 'the security group')
      return { vpc, subnet, group }
    })

    const launched = await step('launch 2 containers' + (kvm ? ' and a VM' : ''), async () => {
      const kinds = ['container', 'container', ...(kvm ? ['vm'] : [])]
      const made = await Promise.all(
        kinds.map(async (kind, i) => {
          const res = await inProject('POST', '/instances', {
            name: `smoke-${i}`,
            instanceType: TYPE,
            imageId: 'debian-12',
            kind,
            subnetId: subnet.id,
            securityGroupIds: [group.id],
          })
          if (res.status !== 202) throw new Error(`launching ${kind} answered ${res.status}: ${JSON.stringify(res.body)}`)
          ids.push(res.body.id)
          return res.body.id as string
        }),
      )
      return Promise.all(
        made.map((id) => waitFor(`/instances/${id}`, (i) => i.state === 'running' && i.privateIp, `instance ${id} to run with an IP`)),
      ) as Promise<{ id: string; privateIp: string }[]>
    })
    const [a, b] = launched as [{ id: string; privateIp: string }, { id: string; privateIp: string }]

    await step('ping the other container', async () => {
      await until(() => inside(a.id, 'ping', '-c', '1', '-W', '2', b.privateIp).code === 0, `${a.id} to reach ${b.privateIp}`, WAIT)
    })

    await step('removing the ICMP rule stops the ping', async () => {
      const current = (await inProject('GET', `/security-groups/${group.id}`)).body
      const ingress = current.ingress.filter((r: { protocol: string }) => r.protocol !== 'icmp')
      expect((await inProject('PUT', `/security-groups/${group.id}`, { ingress, egress: current.egress })).status).toBe(202)
      await waitFor(
        `/security-groups/${group.id}`,
        (g) => g.status === 'available' && !g.ingress.some((r: { protocol: string }) => r.protocol === 'icmp'),
        'the rule change',
      )
      await until(() => inside(a.id, 'ping', '-c', '1', '-W', '2', b.privateIp).code !== 0, 'the ping to stop', WAIT)
    })

    await step('attach a volume and see the disk inside', async () => {
      const mounts = () => Number(inside(a.id, 'sh', '-c', 'wc -l < /proc/mounts').out.trim())
      const before = mounts()
      const volume = (await inProject('POST', '/volumes', { name: 'smoke-data', sizeGib: 1, format: 'filesystem', instanceId: a.id })).body
      await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'available', 'the volume')
      await inProject('POST', `/volumes/${volume.id}/attach`, { instanceId: a.id })
      await waitFor(`/volumes/${volume.id}`, (v) => v.status === 'in-use', 'the volume to attach')
      expect(incus('config', 'device', 'show', a.id).out).toContain(volume.id)
      await until(() => mounts() > before, 'the disk to show in /proc/mounts', WAIT)
    })

    await step('allocate an elastic IP and associate it', async () => {
      const eip = (await inProject('POST', '/elastic-ips', {})).body
      expect(eip.id).toBeTruthy()
      await inProject('PUT', `/elastic-ips/${eip.id}/association`, { subnetId: subnet.id, privateAddress: a.privateIp, instanceId: a.id })
      await waitFor(`/elastic-ips/${eip.id}`, (e) => e.status === 'associated', 'the elastic IP to associate')
      await waitFor(`/instances/${a.id}`, (i) => i.publicIp === eip.address, 'the elastic IP on the instance')
    })

    await step('terminate everything and find nothing left', async () => {
      for (const id of ids) await inProject('DELETE', `/instances/${id}`)
      await waitFor('/instances', (list) => list.every((i: { state: string }) => i.state === 'terminated'), 'the instances to terminate')
      for (const id of ids) await until(() => incus('info', id).code !== 0, `${id} to leave incus list`, WAIT)
      expect(incus('list', '--format', 'csv', '-c', 'n').out).not.toMatch(new RegExp(ids.join('|')))
      await waitFor('/volumes', (list) => list.every((v: { instanceId: string | null }) => v.instanceId === null), 'the volume to be free')
      for (const v of (await inProject('GET', '/volumes')).body) await inProject('DELETE', `/volumes/${v.id}`)
      for (const e of (await inProject('GET', '/elastic-ips')).body) {
        await inProject('DELETE', `/elastic-ips/${e.id}/association`)
        await inProject('DELETE', `/elastic-ips/${e.id}`)
      }
      await inProject('DELETE', `/security-groups/${group.id}`)
      await inProject('DELETE', `/vpcs/${vpc.id}/subnets/${subnet.id}`)
      await waitFor('/security-groups', (list) => list.length === 0, 'the security group to be gone')
      await waitFor(`/vpcs/${vpc.id}/subnets`, (list) => list.length === 0, 'the subnet to be gone')
      expect((await inProject('DELETE', `/vpcs/${vpc.id}`)).status).toBeLessThan(300)
    })
  } finally {
    for (const id of ids) await inProject('DELETE', `/instances/${id}`).catch(() => {}) // a failed step still stops what it started
  }
})
