import { incusOn } from '@cloudhatch/feature-nodes'
import { nicDevice } from '@cloudhatch/feature-vpcs'
import type { ManagedDeps } from '../types/deps.type'

const noStorage = () => {
  throw new Error('No backup storage is set up yet')
}

let current: ManagedDeps = {
  incus: (nodeId) => incusOn(nodeId),
  nic: (projectId, subnetId) => nicDevice(projectId, { subnetId }),
  storage: { put: noStorage, get: noStorage, delete: noStorage },
  reach: (host, port) => ({ host, port }),
  fetch,
}

/** Replaces what the managed services use from other areas: the app gives the backup storage, tests give fakes. */
export const configureManaged = (deps: Partial<ManagedDeps>) => {
  current = { ...current, ...deps }
}

export const deps = () => current
