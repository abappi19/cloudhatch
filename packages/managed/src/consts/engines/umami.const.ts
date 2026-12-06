import { setupUmami } from '../../services/umami.service'
import type { Engine } from '../../types/engine.type'
import v3 from '../../../../../vendor/umami/3.5.1/manifest.json'

export const umami: Engine = {
  title: 'Umami',
  category: 'analytics',
  versions: { '3': v3 },
  port: 3000,
  config: (c, db) => ({
    'environment.DATABASE_URL': `postgresql://${db!.credentials.username}:${encodeURIComponent(db!.credentials.password)}@${db!.host}:${db!.port}/postgres`,
    'environment.APP_SECRET': c.password,
  }),
  health: () => ({ command: ['wget', '-q', '-O', '/dev/null', 'http://127.0.0.1:3000/api/heartbeat'] }),
  url: (_, host) => `http://${host}:3000`,
  requires: { engine: 'postgresql', version: '17' },
  setup: setupUmami,
}
