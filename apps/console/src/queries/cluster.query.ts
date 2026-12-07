import { api, ok } from '../services/api.service'

/** Nodes, services, the job queue, failed jobs and the last backup. Cluster admins only. */
export const getClusterHealth = () => ok(api.v1.cluster.health.get())

/** The control plane's database backups, newest first. */
export const listBackups = () => ok(api.v1.cluster.backups.get())
