import { api, ok } from './api.service'

/** Backs up the control plane's database now; it shows in the list once done. */
export const backUpNow = () => ok(api.v1.cluster.backups.post())
