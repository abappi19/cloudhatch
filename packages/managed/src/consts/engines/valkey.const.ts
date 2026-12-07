import type { Engine } from '../../types/engine.type'
import v9 from '../../../../../vendor/valkey/9.2.1/manifest.json'

export const valkey: Engine = {
  title: 'Valkey',
  category: 'cache',
  versions: { '9': v9 },
  port: 6379,
  // The image's entrypoint appends VALKEY_EXTRA_FLAGS to valkey-server. The password is base64url, so it needs no quoting.
  config: (c) => ({ 'environment.VALKEY_EXTRA_FLAGS': `--requirepass ${c.password} --appendonly yes` }),
  health: (c) => ({ command: ['valkey-cli', 'ping'], env: { REDISCLI_AUTH: c.password } }),
  // ponytail: snapshots only; restoring one means replacing dump.rdb with the server stopped, added with a restore need.
  backup: { dump: (c) => ({ command: ['valkey-cli', '--rdb', '-'], env: { REDISCLI_AUTH: c.password } }) },
  url: (c, host) => `redis://default:${encodeURIComponent(c.password)}@${host}:6379`,
}
