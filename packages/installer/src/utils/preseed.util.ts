export type StorageDriver = 'zfs' | 'lvm' | 'dir'

/**
 * The `incus admin init --preseed` input for a new node: one storage pool, one bridge with NAT for
 * instances, and the default profile using both. JSON is YAML, so it's passed as JSON. ZFS and LVM pools
 * without a disk given are loop files of `poolSize`.
 */
export const preseed = (driver: StorageDriver, poolSize = '50GiB') => ({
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
})
