import { existsSync, rmSync } from 'node:fs'
import { reachable } from './status.service'

/** The files `uninstall --purge` deletes: the control plane's database with its WAL files, and the node config. */
export const dataFiles = (db: string, nodeConfig: string) => [db, `${db}-wal`, `${db}-shm`, nodeConfig]

/**
 * Deletes cloudhatch's data on this machine, refusing while cloudhatch still answers at one of `urls`. Incus and
 * its instances and volumes stay: they are the users' machines, and `incus` still manages them.
 */
export async function purge(urls: string[], files: string[]) {
  if (await reachable(urls)) throw new Error('cloudhatch is still running here. Stop it first: systemctl stop cloudhatch')
  const removed = files.filter((file) => existsSync(file))
  for (const file of removed) rmSync(file)
  return removed
}
