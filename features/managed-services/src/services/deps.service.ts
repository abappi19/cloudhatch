import type { ManagedDeps } from '../types/deps.type'

let current: ManagedDeps | undefined

/** Gives the managed services what they use from Incus, the VPCs and object storage. The app calls it once at start. */
export const configureManaged = (deps: ManagedDeps) => {
  current = deps
}

export const deps = () => {
  if (!current) throw new Error('configureManaged was not called')
  return current
}
