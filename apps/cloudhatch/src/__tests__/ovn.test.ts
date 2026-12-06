import { expect, test } from 'vitest'
import type { InstallStep } from '@cloudhatch/installer/incus-install'
import { applyOvn } from '../services/ovn.service'

const debian = () => ({ id: 'debian', versionId: '13', idLike: [] })

test('runs the OVN steps for a valid config, one setup at a time, and refuses anything else', async () => {
  const ran: InstallStep[][] = []
  let finish!: () => void
  const slow = (steps: InstallStep[]) => {
    ran.push(steps)
    return new Promise<void>((resolve) => (finish = resolve))
  }
  const first = applyOvn({ central: false, encapIp: '100.96.0.2', remote: '100.96.0.1' }, slow, debian)
  expect((await applyOvn({ central: false, encapIp: '100.96.0.2', remote: '100.96.0.1' }, slow, debian)).status).toBe(409)
  finish()
  expect((await first).status).toBe(200)
  expect(ran[0]!.at(-2)).toMatchObject({ run: expect.arrayContaining(['external_ids:ovn-encap-ip=100.96.0.2']) })
  expect((await applyOvn({ central: false, encapIp: '100.96.0.2; rm -rf /', remote: '100.96.0.1' }, slow, debian)).status).toBe(400)
  expect(
    (await applyOvn({ central: true, encapIp: '100.96.0.1', remote: '100.96.0.1' }, () => Promise.reject(new Error('apt broke')), debian)).body,
  ).toMatchObject({
    error: 'Setting up OVN failed: apt broke',
  })
})
