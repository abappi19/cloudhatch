import type { Engine } from '../../types/engine.type'
import v2 from '../../../../../vendor/nats/2.15.3/manifest.json'

export const nats: Engine = {
  title: 'NATS',
  category: 'queue',
  versions: { '2': v2 },
  port: 4222,
  config: (c) => ({
    'oci.entrypoint': `nats-server --jetstream --store_dir /data --http_port 8222 --user ${c.username} --pass ${c.password}`,
  }),
  health: () => ({ command: ['wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:8222/healthz?js-enabled-only=true'] }),
  url: (c, host) => `nats://${c.username}:${encodeURIComponent(c.password)}@${host}:4222`,
}
