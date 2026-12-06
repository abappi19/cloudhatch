import type { Engine } from '../../types/engine.type'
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
  url: (c, host) => `postgresql://${c.username}:${encodeURIComponent(c.password)}@${host}:5432/postgres`,
}
