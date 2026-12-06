import { backupStore } from '@cloudhatch/feature-buckets'
import { incusOn } from '@cloudhatch/feature-nodes'
import { nicDevice } from '@cloudhatch/feature-vpcs'
import type { ManagedDeps } from '../types/deps.type'

let current: ManagedDeps = {
  incus: (nodeId) => incusOn(nodeId),
  nic: (projectId, subnetId) => nicDevice(projectId, { subnetId }),
  storage: backupStore,
  reach: (host, port) => ({ host, port }),
  fetch,
}

/** Replaces what the managed services use from other areas, for tests. */
export const configureManaged = (deps: Partial<ManagedDeps>) => {
  current = { ...current, ...deps }
}

export const deps = () => current
