// Making a node's Incus a member of the cluster, over the same `call` frames as Incus calls, answered by the
// agent itself: `POST /cloudhatch/incus-init` with an IncusInit runs `incus admin init --preseed` on the node
// (packages/installer), so its Incus starts the cluster or joins it, listening on the node's overlay address.
// The control plane sends it once the overlay has given the node an address (plan, Decisions).

export const INCUS_INIT_PATH = '/cloudhatch/incus-init'

/** The node's member name (its node ID), its overlay address, and how it joins: start the cluster, or join with an Incus token. */
export type IncusInit = { name: string; address: string } & ({ bootstrap: true } | { token: string })

/** Where the node's Incus is: not installed, installed but not a cluster member yet, or a member with its storage pool. */
export const incusStates = ['missing', 'installed', 'ready'] as const
