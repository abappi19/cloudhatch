import type { Engine } from '../../types/engine.type'
import v2 from '../../../../../vendor/zot/2.1.23/manifest.json'

const CONFIG = '/etc/zot/config.json'

/** A container registry: OCI images and artifacts in per-project repositories, on the instance's disk. */
export const zot: Engine = {
  title: 'Zot',
  category: 'registry',
  versions: { '2': v2 },
  port: 5000,
  config: () => ({}),
  tokenAuth: true,
  files: (_, auth) => ({
    [CONFIG]: JSON.stringify({
      distSpecVersion: '1.1.1',
      storage: { rootDirectory: '/var/lib/registry', dedupe: true, gc: true },
      http: { address: '0.0.0.0', port: '5000', auth: { bearer: { realm: auth!.realm, service: auth!.serviceId, cert: '/etc/zot/token.pem' } } },
      log: { level: 'info' },
    }),
    '/etc/zot/token.pem': auth!.publicKey,
  }),
  // The image is distroless: the health check is Zot's own, run without a shell.
  health: () => ({ command: ['/usr/bin/zot', 'healthcheck', '--insecure-skip-verify', CONFIG], shell: false }),
  url: (_, host) => `${host}:5000`,
}
