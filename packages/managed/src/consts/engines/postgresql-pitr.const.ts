import type { Engine, EngineContext } from '../../types/engine.type'
import v17 from '../../../../../vendor/postgresql/17.12/pitr/manifest.json'
import { postgresql } from './postgresql.const'

const CONF = '/etc/pgbackrest/pgbackrest.conf'
const START = '/usr/local/bin/cloudhatch-start.sh'

// pgBackRest's repository: the project's PITR bucket, one path per service, WAL archived as it fills.
const pgbackrestConf = ({ serviceId, s3 }: EngineContext) => {
  const endpoint = new URL(s3!.endpoint)
  return [
    '[global]',
    'repo1-type=s3',
    `repo1-path=/${serviceId}`,
    `repo1-s3-bucket=${s3!.bucket}`,
    `repo1-s3-endpoint=${endpoint.hostname}`,
    `repo1-storage-port=${endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80)}`,
    `repo1-s3-region=${s3!.region}`,
    `repo1-s3-key=${s3!.accessKeyId}`,
    `repo1-s3-key-secret=${s3!.secretAccessKey}`,
    'repo1-s3-uri-style=path',
    'repo1-retention-full=2',
    'start-fast=y',
    'archive-async=y',
    '',
    '[main]',
    'pg1-path=/var/lib/postgresql/data',
    'pg1-user=admin',
    '',
  ].join('\n')
}

// Restores the source's backups up to the time into an empty data directory, once, then starts PostgreSQL
// with WAL archiving on. Without a restore it is the image's own start.
const startScript = ({ restoreFrom }: EngineContext) => `#!/bin/sh
set -e
PGDATA=/var/lib/postgresql/data
${
  restoreFrom
    ? `if [ ! -s "$PGDATA/PG_VERSION" ]; then
  install -d -o postgres -g postgres -m 700 "$PGDATA"
  gosu postgres pgbackrest --stanza=main --repo1-path=/${restoreFrom.serviceId} --type=time "--target=${restoreFrom.time}" --target-action=promote restore
fi`
    : ''
}
exec docker-entrypoint.sh postgres -c archive_mode=on -c "archive_command=pgbackrest --stanza=main archive-push %p"
`

/** PostgreSQL with pgBackRest: WAL archived to the project's bucket, so a new service can be made at any second since. */
export const postgresqlPitr: Engine = {
  ...postgresql,
  title: 'PostgreSQL with point-in-time recovery',
  versions: { '17': v17 },
  objectStorage: 'project',
  pointInTime: true,
  config: (c) => ({ ...postgresql.config(c), 'oci.entrypoint': START }),
  files: (_, context) => ({ [CONF]: pgbackrestConf(context), [START]: startScript(context) }),
  // The stanza on its own path (a restored service archives its new timeline there), then a first full backup.
  afterStart: () => [
    { command: ['gosu', 'postgres', 'pgbackrest', '--stanza=main', 'stanza-create'] },
    { command: ['gosu', 'postgres', 'pgbackrest', '--stanza=main', '--type=full', 'backup'] },
  ],
  // Daily: an incremental pgBackRest backup, and the logical dump the other engines keep too.
  backup: {
    dump: (c) => ({ command: ['sh', '-c', `gosu postgres pgbackrest --stanza=main backup >&2 && pg_dumpall -U ${c.username} --clean --if-exists`] }),
    restore: postgresql.backup!.restore,
  },
}
