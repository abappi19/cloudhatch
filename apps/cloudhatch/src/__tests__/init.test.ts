import { expect, test } from 'vitest'
import { getCluster } from '@cloudhatch/feature-setup'
import { initCluster, initInput, setupToken } from '../services/init.service'

const flags = { 'admin-username': 'ops', 'cluster-name': 'lab', roles: 'control' }

test('init --non-interactive names every missing or bad flag', () => {
  expect(() => initInput({ roles: 'control,gpu' }, 'short')).toThrow(/--admin-username[\s\S]*CLOUDHATCH_ADMIN_PASSWORD[\s\S]*--cluster-name[\s\S]*--roles/)
  expect(initInput(flags, 'a-long-enough-password')).toEqual({
    admin: { username: 'ops', password: 'a-long-enough-password' },
    clusterName: 'lab',
    roles: ['control'],
  })
  expect(initInput({ 'admin-username': 'ops', 'cluster-name': 'lab' }, 'a-long-enough-password').roles).toEqual(['control', 'compute'])
})

test('setup-token gives a token while setup is open and replaces it on each run', async () => {
  const first = await setupToken()
  const second = await setupToken()
  expect(first).toBeTruthy()
  expect(second).not.toBe(first)
  // Only the newest works: the database holds the hash of the second.
  expect((await getCluster())?.setupTokenHash).toBe(new Bun.CryptoHasher('sha256').update(second!).digest('hex'))
})

test('init sets the cluster up once', async () => {
  const done = await initCluster(initInput(flags, 'a-long-enough-password'))
  expect(done.admin.username).toBe('ops')
  expect(await getCluster()).toMatchObject({ name: 'lab', roles: ['control'] })
  // setup-token has nothing to give once setup is done.
  expect(await setupToken()).toBeUndefined()
  await expect(initCluster(initInput(flags, 'a-long-enough-password'))).rejects.toThrow('This cluster is already set up.')
})
