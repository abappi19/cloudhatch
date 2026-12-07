import { afterAll, expect, test } from 'vitest'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { objectStoreKeys, objectStoreSteps } from '../object-store.service'

const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-object-store-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

test('makes the secrets once, root only, reads it back after, and puts it in the environment', () => {
  delete process.env.CLOUDHATCH_S3_ADMIN_KEY
  delete process.env.CLOUDHATCH_S3_ADMIN_SECRET
  const path = join(dir, 'etc/object-store.env')
  const first = objectStoreKeys(path)!
  expect(first.CLOUDHATCH_S3_ADMIN_KEY).toMatch(/^CHS3[0-9A-F]{16}$/)
  expect(first.CLOUDHATCH_S3_ADMIN_SECRET).toHaveLength(40)
  expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(objectStoreKeys(path)).toEqual(first)
  expect(first.CLOUDHATCH_S3_FILER_JWT_KEY).toHaveLength(40)
  expect(first.CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY).not.toBe(first.CLOUDHATCH_S3_FILER_JWT_KEY)
  expect(process.env.CLOUDHATCH_S3_ADMIN_KEY).toBe(first.CLOUDHATCH_S3_ADMIN_KEY)
  expect(objectStoreKeys('/proc/no/such/dir/object-store.env')).toBeUndefined()
})

test('installs the pinned SeaweedFS for the arch, with its checksum, as a service reading the key', () => {
  const steps = objectStoreSteps('arm64')
  expect(steps[0]).toMatchObject({ download: expect.stringContaining('linux_arm64_large_disk.tar.gz'), sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
  const unit = steps.find((s) => 'write' in s && s.write.endsWith('.service')) as { content: string }
  expect(unit.content).toContain('EnvironmentFile=/etc/cloudhatch/object-store.env')
  expect(unit.content).toContain('ExecStart=/opt/cloudhatch/seaweedfs/4.56/run.sh')
  expect(unit.content).toContain('DynamicUser=yes\nStateDirectory=cloudhatch/seaweedfs\n')
  expect(unit.content).not.toContain('User=root')
  expect(steps.find((s) => 'write' in s && s.write.endsWith('run.sh'))).toMatchObject({ content: expect.stringContaining('weed" server') })
  // The service's dynamic user can reach run.sh before the service starts: the folders are made under umask 077.
  const open = steps.findIndex((s) => 'run' in s && s.run.join(' ') === 'chmod 755 /opt/cloudhatch /opt/cloudhatch/seaweedfs /opt/cloudhatch/seaweedfs/4.56')
  expect(open).toBeGreaterThan(0)
  expect(open).toBeLessThan(steps.findIndex((s) => 'run' in s && s.run.includes('enable')))
  expect(() => objectStoreSteps('riscv64')).toThrow('no build for riscv64')
})
