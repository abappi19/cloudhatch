import { expect, test } from 'vitest'
import { vendorData } from '../cloud-init.util'

const KEY = 'ssh-ed25519 AAAA test'

test('installs and starts the SSH server of each image family, and keeps the key', () => {
  expect(vendorData(KEY, 'debian')).toBe(
    `#cloud-config\nssh_authorized_keys:\n  - ${KEY}\npackages:\n  - openssh-server\nruncmd:\n  - [systemctl, enable, --now, ssh]\n`,
  )
  expect(vendorData(KEY, 'alpine')).toContain('  - openssh\nruncmd:\n  - [rc-update, add, sshd, default]\n  - [rc-service, sshd, start]')
  expect(vendorData(KEY, 'rhel')).toContain('  - openssh-server\nruncmd:\n  - [systemctl, enable, --now, sshd]')
})

test('an image of no known family gets only the key', () => {
  expect(vendorData(KEY)).toBe(`#cloud-config\nssh_authorized_keys:\n  - ${KEY}\n`)
})
