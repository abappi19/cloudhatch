import { expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startFakeIncus } from '@cloudhatch/fake-incus'
import { unixTransport } from '@cloudhatch/incus'
import { vmSupport } from '../services/incus-init.service'

test('a node runs VMs only when Incus lists the qemu driver, and says why not otherwise', async () => {
  const socket = join(tmpdir(), `cloudhatch-vm-support-${process.pid}.sock`)
  const withQemu = startFakeIncus(socket)
  expect(await vmSupport(unixTransport(socket))).toEqual({ kvm: true })
  await withQemu.stop()

  const lxcOnly = startFakeIncus(socket, { drivers: 'lxc' })
  expect(await vmSupport(unixTransport(socket))).toMatchObject({ kvm: false, kvmReason: expect.stringMatching(/KVM|kvm|QEMU/) })
  await lxcOnly.stop()
})
