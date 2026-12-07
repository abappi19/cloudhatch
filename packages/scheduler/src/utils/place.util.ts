/** A node the scheduler may choose, with what it has left after the instances already on it. */
export type Candidate = {
  id: string
  roles: readonly string[]
  status: string
  arch: string | null
  kvm: boolean | null
  free: { cpus: number; memoryMb: number; diskGb?: number }
  /** The anti-affinity groups that already have an instance on this node. */
  groups?: readonly string[]
}

/** What an instance needs. `arch` only when its image is built for one; `group` keeps it off nodes that hold that group. */
export type Demand = { cpus: number; memoryMb: number; diskGb: number; vm: boolean; arch?: string; group?: string }

/** Whether `node` can take the instance: a ready compute node of the right arch, with KVM for a VM, room for it, and none of its group. */
export const fits = (demand: Demand, node: Candidate) =>
  node.status === 'ready' &&
  node.roles.includes('compute') &&
  (!demand.arch || node.arch === demand.arch) &&
  (!demand.vm || node.kvm === true) &&
  node.free.cpus >= demand.cpus &&
  node.free.memoryMb >= demand.memoryMb &&
  (node.free.diskGb === undefined || node.free.diskGb >= demand.diskGb) &&
  !(demand.group && node.groups?.includes(demand.group))

/**
 * The node to run the instance on: of those it fits, the one with the most free memory (ties by ID, so the
 * choice is stable). Undefined when none fits.
 *
 * ponytail: vCPUs are not overcommitted and memory is the only weight; add a CPU ratio and a spread weight
 * when nodes fill unevenly.
 */
export const place = (demand: Demand, nodes: readonly Candidate[]) =>
  nodes.filter((node) => fits(demand, node)).sort((a, b) => b.free.memoryMb - a.free.memoryMb || a.id.localeCompare(b.id))[0]
