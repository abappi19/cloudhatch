import { existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { reachable } from './status.service'

/**
 * What `uninstall --purge` deletes: the control plane's database with its WAL files, the master key beside
 * it, and the config folder (/etc/cloudhatch: the node's config and certificate, the WireGuard key, the
 * object store's and PowerDNS's keys, the service's settings). Backups beside the database stay.
 */
export const dataFiles = (db: string, configDir: string) => [db, `${db}-wal`, `${db}-shm`, join(dirname(db), 'master.key'), configDir]

/**
 * Deletes cloudhatch's data on this machine, refusing while cloudhatch still answers at one of `urls`. Incus and
 * its instances and volumes stay: they are the users' machines, and `incus` still manages them.
 */
export async function purge(urls: string[], files: string[]) {
  if (await reachable(urls)) throw new Error('cloudhatch is still running here. Stop it first: systemctl stop cloudhatch')
  const removed = files.filter((file) => existsSync(file))
  for (const file of removed) rmSync(file, { recursive: true })
  return removed
}
