import type { Engine } from '../../types/engine.type'
import { mysqlPasswordHash } from '../../utils/mysql-password.util'
import v11 from '../../../../../vendor/mariadb/11.8.10/manifest.json'

// Over TCP, so the server the image runs while it initialises (sockets only) doesn't count; the password
// goes in MYSQL_PWD, never on the command line.
const client = (c: { username: string; password: string }, ...args: string[]) => ({
  command: ['mariadb', '-h', '127.0.0.1', '-u', c.username, ...args],
  env: { MYSQL_PWD: c.password },
})

/** MariaDB, the MySQL-compatible database, run unmodified (GPL-2.0). */
export const mariadb: Engine = {
  title: 'MariaDB',
  category: 'database',
  versions: { '11.8': v11 },
  port: 3306,
  config: (c) => ({ 'environment.MARIADB_ROOT_PASSWORD': c.password, 'environment.MARIADB_USER': c.username, 'environment.MARIADB_PASSWORD': c.password }),
  // The image makes the user with rights on no database; this first-start script makes it the admin.
  files: (c) => ({ '/docker-entrypoint-initdb.d/cloudhatch-admin.sql': `GRANT ALL PRIVILEGES ON *.* TO '${c.username}'@'%' WITH GRANT OPTION;\n` }),
  health: (c) => ({ command: ['mariadb-admin', '-h', '127.0.0.1', '-u', c.username, 'ping'], env: { MYSQL_PWD: c.password } }),
  backup: {
    dump: (c) => ({
      command: ['mariadb-dump', '-h', '127.0.0.1', '-u', c.username, '--all-databases', '--single-transaction', '--routines', '--events'],
      env: { MYSQL_PWD: c.password },
    }),
    restore: (c) => client(c),
  },
  sql: {
    client: (c, statement) => client(c, '-N', '-B', '-e', statement),
    separator: '\t',
    listDatabases:
      "select schema_name, 'admin' from information_schema.schemata where schema_name not in ('mysql', 'information_schema', 'performance_schema', 'sys') order by 1",
    createDatabase: (name, owner) => `create database \`${name}\`${owner ? `; grant all privileges on \`${name}\`.* to '${owner}'@'%'` : ''}`,
    dropDatabase: (name) => `drop database \`${name}\``,
    listUsers: "select user from mysql.user where host = '%' and user not in ('admin', 'root') order by 1",
    createUser: (name, password) => `create user '${name}'@'%' identified by password '${mysqlPasswordHash(password)}'`,
    setPassword: (name, password) => `alter user '${name}'@'%' identified by password '${mysqlPasswordHash(password)}'`,
    dropUser: (name) => `drop user '${name}'@'%'`,
  },
  url: (c, host) => `mysql://${c.username}:${encodeURIComponent(c.password)}@${host}:3306`,
}
