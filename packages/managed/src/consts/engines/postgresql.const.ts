import type { Engine } from '../../types/engine.type'
import { scramVerifier } from '../../utils/scram.util'
import v16 from '../../../../../vendor/postgresql/16.16/manifest.json'
import v17 from '../../../../../vendor/postgresql/17.12/manifest.json'

export const postgresql: Engine = {
  title: 'PostgreSQL',
  category: 'database',
  versions: { '16': v16, '17': v17 },
  port: 5432,
  config: (c) => ({ 'environment.POSTGRES_USER': c.username, 'environment.POSTGRES_PASSWORD': c.password }),
  // Over TCP, so the server the image runs while it initialises (sockets only) doesn't count.
  health: (c) => ({ command: ['pg_isready', '-q', '-h', '127.0.0.1', '-U', c.username] }),
  // Inside the instance the image trusts local socket connections, so no password is passed.
  backup: {
    dump: (c) => ({ command: ['pg_dumpall', '-U', c.username, '--clean', '--if-exists'] }),
    restore: (c) => ({ command: ['psql', '-q', '-U', c.username, '-d', 'postgres'] }),
  },
  sql: {
    client: (c, statement) => ({ command: ['psql', '-U', c.username, '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement] }),
    separator: '|',
    listDatabases: "select datname, pg_get_userbyid(datdba) from pg_database where not datistemplate and datname <> 'postgres' order by 1",
    createDatabase: (name, owner) => `create database "${name}"${owner ? ` owner "${owner}"` : ''}`,
    dropDatabase: (name) => `drop database "${name}" with (force)`,
    listUsers: "select rolname from pg_roles where rolcanlogin and rolname <> 'admin' order by 1",
    createUser: (name, password) => `create role "${name}" login password '${scramVerifier(password)}'`,
    setPassword: (name, password) => `alter role "${name}" password '${scramVerifier(password)}'`,
    dropUser: (name) => `drop role "${name}"`,
  },
  url: (c, host) => `postgresql://${c.username}:${encodeURIComponent(c.password)}@${host}:5432/postgres`,
}
