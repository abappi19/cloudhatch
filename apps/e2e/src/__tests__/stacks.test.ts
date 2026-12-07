import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { runStacksCli } from '../../../cloudhatch/src/services/stacks-cli.service'
import { seaweedfsEnabled, startSeaweedfs } from '../seaweedfs'
import { signedIn, startStack, until } from './stack'

// One YAML stack through the CLI against a real stack: apply, apply again (no changes), delete, nothing left.
// The bucket needs the object store, so it is in the template only when SeaweedFS is set up (see seaweedfs.ts).
if (seaweedfsEnabled) await startSeaweedfs()
const stack = await startStack()
const { token, project, inProject } = await signedIn(stack)

const bucket = seaweedfsEnabled ? `  site: { type: cloudhatch::storage::bucket, properties: { name: 'smoke-\${param:suffix}' } }\n` : ''
const template = `
parameters:
  suffix: { type: string, default: x }
resources:
  net: { type: cloudhatch::network::vpc, properties: { name: smoke, cidrBlock: 10.77.0.0/16 } }
  sub: { type: cloudhatch::network::subnet, properties: { name: a, vpcId: '\${ref:net}', cidrBlock: 10.77.1.0/24 } }
  web: { type: cloudhatch::network::security-group, properties: { name: web, vpcId: '\${ref:net}', ingress: [{ protocol: tcp, ports: '22', cidrBlock: 0.0.0.0/0 }] } }
  vm: { type: cloudhatch::compute::instance, properties: { name: smoke-vm, instanceType: t2.small, imageId: debian-12, subnetId: '\${ref:sub}', securityGroupIds: ['\${ref:web}'] } }
${bucket}`
const file = join(mkdtempSync(join(tmpdir(), 'stack-smoke-')), 'smoke.yaml')
writeFileSync(file, template)

process.env.CLOUDHATCH_URL = stack.url
process.env.CLOUDHATCH_TOKEN = token
const run = async (args: string[]) => {
  const lines: string[] = []
  const code = await runStacksCli([...args, '--project', project.id], { prompt: async () => true, out: (l) => lines.push(l) })
  return { code, out: lines.join('\n') }
}
// A terminated instance stays listed, for the console and the activity log.
const list = async (path: string) => ((await inProject('GET', path)).body as { state?: string }[]).filter((r) => r.state !== 'terminated').length

test('apply creates it, a second apply changes nothing, delete cleans it all up', { timeout: 180_000 }, async () => {
  const first = await run(['apply', '-f', file, '--yes'])
  expect(first.out).toContain('smoke: applied')
  expect(first.code).toBe(0)
  expect(await list('/instances')).toBe(1)
  expect(await list('/vpcs')).toBe(1)

  expect((await run(['plan', '-f', file])).out).toBe('No changes.')
  const second = await run(['apply', '-f', file, '--yes'])
  expect(second.code).toBe(0)
  expect(await list('/instances')).toBe(1)

  expect((await run(['stacks', 'delete', 'smoke', '--yes'])).code).toBe(0)
  await until(async () => (await list('/stacks')) === 0, 'the stack to be deleted', 90_000)
  for (const kind of ['instances', 'security-groups', 'vpcs', 'buckets']) {
    if (kind === 'buckets' && !bucket) continue
    await until(async () => (await list(`/${kind}`)) === 0, `the ${kind} to be gone`, 60_000)
  }
  expect(stack.incus.instances.size).toBe(0)
})
