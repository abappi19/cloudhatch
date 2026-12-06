import { expect, test } from 'vitest'
import { initIncus } from '../services/incus-init.service'

// Never reached: a refused request doesn't ask Incus anything.
const local = () => Promise.reject(new Error('Incus was asked'))

test('setting Incus up takes a node ID and an IP address only', async () => {
  for (const body of [
    { name: 'node-1', address: '100.96.0.1; rm -rf /', bootstrap: true },
    { name: 'node-1', address: 'cloud.example.com', token: 't' },
    { name: '../etc', address: '100.96.0.1', bootstrap: true },
    { name: 'node-1', address: '100.96.0.1' },
  ])
    expect(await initIncus(body, local)).toMatchObject({ status: 400 })
})
