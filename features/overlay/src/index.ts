import { Elysia } from 'elysia'
import { env } from '@cloudhatch/core/consts/env'
import { SYNC_MS } from './consts/overlay.const'
import { syncOverlay } from './services/sync.service'

let syncing: Timer | undefined

/** The WireGuard overlay between the nodes, kept in sync every SYNC_MS unless CLOUDHATCH_OVERLAY is `off`. */
export const overlayFeature = new Elysia({ name: 'feature-overlay' })
  .onStart(() => {
    if (!env.CLOUDHATCH_OVERLAY) return
    syncing = setInterval(() => syncOverlay().catch((error) => console.error(`Syncing the overlay failed: ${(error as Error).message}`)), SYNC_MS)
  })
  .onStop(() => clearInterval(syncing))

export { overlayAddress, ownAddress, syncOverlay } from './services/sync.service'
