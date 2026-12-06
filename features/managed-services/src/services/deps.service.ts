import { backupStore } from '@cloudhatch/feature-buckets'
import { ownsZone } from '@cloudhatch/feature-dns-zones'
import { issueCertificate } from '@cloudhatch/feature-exposure'
import { incusOn } from '@cloudhatch/feature-nodes'
import { nicDevice } from '@cloudhatch/feature-vpcs'
import type { ManagedDeps } from '../types/deps.type'

const noBucket = () => {
  throw new Error('Service buckets are not available yet')
}

let current: ManagedDeps = {
  incus: (nodeId) => incusOn(nodeId),
  nic: (projectId, subnetId) => nicDevice(projectId, { subnetId }),
  storage: backupStore,
  serviceBucket: { grant: noBucket, revoke: noBucket },
  applyEdge: async () => {
    throw new Error('The edge does not serve registries yet')
  },
  issueCertificate: (hostname) => issueCertificate(hostname),
  ownsZone,
  reach: (host, port) => ({ host, port }),
  fetch,
}

/** Replaces what the managed services use from other areas, for tests. */
export const configureManaged = (deps: Partial<ManagedDeps>) => {
  current = { ...current, ...deps }
}

export const deps = () => current
