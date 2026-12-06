import { expect, test } from 'vitest'
import { getCluster } from '@cloudhatch/feature-setup'
import { initCluster, initInput } from '../services/init.service'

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

test('init sets the cluster up once', async () => {
  const done = await initCluster(initInput(flags, 'a-long-enough-password'))
  expect(done.admin.username).toBe('ops')
  expect(await getCluster()).toMatchObject({ name: 'lab', roles: ['control'] })
  await expect(initCluster(initInput(flags, 'a-long-enough-password'))).rejects.toThrow('This cluster is already set up.')
})
