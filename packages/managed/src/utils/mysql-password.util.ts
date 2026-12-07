import { createHash } from 'node:crypto'

const sha1 = (data: string | Buffer) => createHash('sha1').update(data).digest()

/**
 * The hash MariaDB stores for `password` with mysql_native_password: `*` and SHA1(SHA1(password)) in upper
 * hex. `IDENTIFIED BY PASSWORD '…'` takes it, so the password never reaches a command line or a log.
 */
export const mysqlPasswordHash = (password: string) => `*${sha1(sha1(password)).toString('hex').toUpperCase()}`
