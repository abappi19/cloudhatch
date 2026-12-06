export type StorageDriver = 'zfs' | 'lvm' | 'dir'

/** This node in the Incus cluster: its member name (the node ID), the private address members reach it on, and how it joins. */
export type ClusterMember = { name: string; address: string } & ({ bootstrap: true } | { token: string })

/** The port each node's Incus listens on, for the other members only. */
export const INCUS_PORT = 8443

/**
 * The `incus admin init --preseed` input for a new node (JSON is YAML, so it's passed as JSON). Every node is
 * a member of one Incus cluster (plan, Decisions), listening on its private `address` only.
 * - The first node starts the cluster with one storage pool `default`, one bridge with NAT for instances,
 *   and the default profile using both. ZFS and LVM pools without a disk are loop files of `poolSize`.
 * - A later node joins with a token; the pool, bridge and profile come from the cluster, so only the pool's
 *   size on this member is given. The pool's driver is the first node's.
 */
export function preseed(driver: StorageDriver, member: ClusterMember, poolSize = '50GiB') {
  const address = `${member.address}:${INCUS_PORT}`
  if ('token' in member)
    return {
      cluster: {
        enabled: true,
        server_name: member.name,
        server_address: address,
        cluster_token: member.token,
        member_config: driver === 'dir' ? [] : [{ entity: 'storage-pool', name: 'default', key: 'size', value: poolSize }],
      },
    }
  return {
    config: { 'core.https_address': address },
    networks: [{ name: 'incusbr0', type: 'bridge', config: { 'ipv4.address': 'auto', 'ipv4.nat': 'true', 'ipv6.address': 'none' } }],
    storage_pools: [{ name: 'default', driver, config: driver === 'dir' ? {} : { size: poolSize } }],
    profiles: [
      {
        name: 'default',
        devices: {
          root: { type: 'disk', path: '/', pool: 'default' },
          eth0: { type: 'nic', name: 'eth0', network: 'incusbr0' },
        },
      },
    ],
    cluster: { enabled: true, server_name: member.name },
  }
}
