import { untyped } from '../services/api.service'

/** Where each instance on a node would move if the node went into maintenance; `to` is null when nothing fits. */
export type DrainMove = { instanceId: string; name: string; project: string; to: string | null }

/** The drain preview. ponytail: agent7's route isn't in the API yet, so this is its expected shape. */
export const getDrainPreview = (node: string) => untyped<{ moves: DrainMove[] }>('GET', `/v1/nodes/${node}/drain/preview`)
