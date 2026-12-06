/** The overlay's addresses: one /32 per node from 100.96.0.0/16 (shared address space, which no VPC can use). */
export const OVERLAY_PREFIX = '100.96'

/** How often the control plane reads every node's key and pushes the peer lists. */
export const SYNC_MS = 30_000
