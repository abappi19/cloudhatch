import { api, ok, untyped } from './api.service'

/** Puts a node into maintenance: nothing new is placed on it, and its instances move to other nodes. */
export const startMaintenance = (node: string) => ok(api.v1.nodes({ node }).drain.post())

/** Takes a node out of maintenance. ponytail: not in the API yet; expected as DELETE on the drain route. */
export const endMaintenance = (node: string) => untyped<unknown>('DELETE', `/v1/nodes/${node}/drain`)
