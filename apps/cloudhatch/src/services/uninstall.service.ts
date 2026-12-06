import { existsSync, rmSync } from 'node:fs'

/** The files `uninstall --purge` deletes: the control plane's database with its WAL files, and the node config. */
export const dataFiles = (db: string, nodeConfig: string) => [db, `${db}-wal`, `${db}-shm`, nodeConfig]

/**
 * Deletes cloudhatch's data on this machine, refusing while cloudhatch still answers at `url`. Incus and
 * its instances and volumes stay: they are the users' machines, and `incus` still manages them.
 */
export async function purge(url: string, files: string[]) {
  const running = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000) })
    .then((res) => res.ok)
    .catch(() => false)
  if (running) throw new Error('cloudhatch is still running here. Stop it first: systemctl stop cloudhatch')
  const removed = files.filter((file) => existsSync(file))
  for (const file of removed) rmSync(file)
  return removed
}
