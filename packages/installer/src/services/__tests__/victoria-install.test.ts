import { expect, test } from 'vitest'
import logs from '../../../../../vendor/victorialogs/1.55.0/manifest.json'
import metrics from '../../../../../vendor/victoriametrics/1.157.0/manifest.json'
import { victoriaSteps } from '../victoria-install.service'

test.each([
  [
    metrics,
    'victoria-metrics-linux-arm64',
    'ExecStart=/opt/cloudhatch/victoriametrics/1.157.0/victoria-metrics-prod -storageDataPath=/var/lib/cloudhatch/victoriametrics',
  ],
  [logs, 'victoria-logs-linux-arm64', 'ExecStart=/opt/cloudhatch/victorialogs/1.55.0/victoria-logs-prod -storageDataPath=/var/lib/cloudhatch/victorialogs'],
])('installs the pinned %# build for the arch, with its checksum, as a service of its own', (component, asset, exec) => {
  const steps = victoriaSteps(component, 'arm64')
  expect(steps[0]).toMatchObject({ download: expect.stringContaining(asset), sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
  const unit = steps.find((s) => 'write' in s && s.write.endsWith('.service')) as { content: string }
  expect(unit.content).toContain(exec)
  expect(unit.content).toContain('DynamicUser=yes')
  expect(unit.content).not.toContain('User=root')
  // The dynamic user can reach the binary before the service starts, and the service starts last.
  const open = steps.findIndex((s) => 'run' in s && s.run[0] === 'chmod')
  expect(open).toBeGreaterThan(0)
  expect(open).toBeLessThan(steps.findIndex((s) => 'run' in s && s.run.includes('enable')))
  expect(() => victoriaSteps(component, 'riscv64')).toThrow('no build for riscv64')
})
