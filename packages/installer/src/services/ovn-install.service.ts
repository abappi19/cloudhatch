import type { OsRelease } from '../utils/os-release.util'
import type { InstallStep } from './incus-install.service'

/**
 * The steps that make this node an OVN chassis (vendor/ovn/22.03), and on the central node also OVN's
 * databases and northd, listening on its overlay address. The packages install only when OVN isn't there
 * yet; the settings are applied every time, so the steps are safe to run again. Debian and Ubuntu only.
 * ponytail: one central node; three for HA (OVN's clustered databases) when a cluster needs to survive
 * losing it.
 */
export function ovnSteps(
  os: OsRelease,
  { central, encapIp, remote }: { central: boolean; encapIp: string; remote: string },
  installed = { host: Bun.which('ovn-controller') !== null, central: Bun.which('ovn-northd') !== null },
): InstallStep[] {
  if (![os.id, ...os.idLike].some((f) => f === 'debian' || f === 'ubuntu')) throw new Error(`Installing OVN on ${os.id} ${os.versionId} is not supported yet.`)
  const packages = [...(installed.host ? [] : ['ovn-host', 'openvswitch-switch']), ...(central && !installed.central ? ['ovn-central'] : [])]
  return [
    ...(packages.length ? [{ run: ['apt-get', 'update'] }, { run: ['apt-get', 'install', '-y', ...packages] }] : []),
    ...(central
      ? [
          { run: ['systemctl', 'enable', '--now', 'ovn-central'] },
          { run: ['ovn-nbctl', 'set-connection', `ptcp:6641:${encapIp}`] },
          { run: ['ovn-sbctl', 'set-connection', `ptcp:6642:${encapIp}`] },
        ]
      : []),
    {
      run: [
        'ovs-vsctl',
        'set',
        'open_vswitch',
        '.',
        `external_ids:ovn-remote=tcp:${remote}:6642`,
        'external_ids:ovn-encap-type=geneve',
        `external_ids:ovn-encap-ip=${encapIp}`,
      ],
    },
    { run: ['systemctl', 'enable', '--now', 'ovn-host'] },
  ]
}
