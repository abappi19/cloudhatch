import { restore } from '@cloudhatch/backup/restore'
import { reachable } from './status.service'

/**
 * Puts a backup in place of the control plane's database at `dbPath`, refusing while cloudhatch still answers
 * at one of `urls`. Returns where the replaced database was kept, if there was one.
 */
export async function restoreBackup(urls: string[], file: string, dbPath: string) {
  if (await reachable(urls)) throw new Error('cloudhatch is still running here. Stop it first: systemctl stop cloudhatch')
  return restore(file, dbPath)
}
