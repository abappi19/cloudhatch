import { expect, test } from 'vitest'
import { keyFile, sshCommand } from '../ssh.util'

test('names the key file and builds the ssh command the way AWS shows them', () => {
  expect(keyFile('laptop')).toBe('laptop.pem')
  expect(sshCommand('laptop', 'debian', '10.1.2.3')).toBe('ssh -i "laptop.pem" debian@10.1.2.3')
})
