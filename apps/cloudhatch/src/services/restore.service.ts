import { restore } from '@cloudhatch/backup/restore'
import { reachable } from './status.service'

/**
 * Puts a backup in place of the control plane's database at `dbPath`, refusing while cloudhatch still answers
 * at `url`. Returns where the replaced database was kept, if there was one.
 */
export async function restoreBackup(url: string, file: string, dbPath: string) {
  if (await reachable(url)) throw new Error('cloudhatch is still running here. Stop it first: systemctl stop cloudhatch')
  return restore(file, dbPath)
}
