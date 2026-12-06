import { expect, test } from 'vitest'
import { ovnSteps } from '../ovn-install.service'

const debian = { id: 'debian', versionId: '13', idLike: [] }
const none = { host: false, central: false }

test('the central node gets the databases on its overlay address, and every node tunnels over the overlay', () => {
  expect(ovnSteps(debian, { central: true, encapIp: '100.96.0.1', remote: '100.96.0.1' }, none)).toEqual([
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', 'ovn-host', 'openvswitch-switch', 'ovn-central'] },
    { run: ['systemctl', 'enable', '--now', 'ovn-central'] },
    { run: ['ovn-nbctl', 'set-connection', 'ptcp:6641:100.96.0.1'] },
    { run: ['ovn-sbctl', 'set-connection', 'ptcp:6642:100.96.0.1'] },
    {
      run: [
        'ovs-vsctl',
        'set',
        'open_vswitch',
        '.',
        'external_ids:ovn-remote=tcp:100.96.0.1:6642',
        'external_ids:ovn-encap-type=geneve',
        'external_ids:ovn-encap-ip=100.96.0.1',
      ],
    },
    { run: ['systemctl', 'enable', '--now', 'ovn-host'] },
  ])
})

test('a chassis that has OVN already only gets its settings again', () => {
  expect(ovnSteps(debian, { central: false, encapIp: '100.96.0.2', remote: '100.96.0.1' }, { host: true, central: false })).toEqual([
    {
      run: [
        'ovs-vsctl',
        'set',
        'open_vswitch',
        '.',
        'external_ids:ovn-remote=tcp:100.96.0.1:6642',
        'external_ids:ovn-encap-type=geneve',
        'external_ids:ovn-encap-ip=100.96.0.2',
      ],
    },
    { run: ['systemctl', 'enable', '--now', 'ovn-host'] },
  ])
  expect(() => ovnSteps({ id: 'fedora', versionId: '41', idLike: [] }, { central: false, encapIp: '1.1.1.1', remote: '1.1.1.1' })).toThrow('not supported')
})
