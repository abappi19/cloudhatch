import type { Engine } from '../../types/engine.type'
import v2 from '../../../../../vendor/zot/2.1.23/manifest.json'

const CONFIG = '/etc/zot/config.json'

/** A container registry: OCI images and artifacts in the project's repositories, kept in a bucket of its own. */
export const zot: Engine = {
  title: 'Zot',
  category: 'registry',
  versions: { '2': v2 },
  port: 5000,
  config: () => ({}),
  tokenAuth: true,
  objectStorage: true,
  https: true,
  files: (_, { tokenAuth: auth, s3 }) => ({
    [CONFIG]: JSON.stringify({
      distSpecVersion: '1.1.1',
      // Images go to the bucket, so they outlive the node; the local directory keeps only Zot's own state.
      storage: {
        rootDirectory: '/var/lib/registry',
        dedupe: false,
        gc: true,
        storageDriver: {
          name: 's3',
          regionendpoint: s3!.endpoint,
          region: s3!.region,
          bucket: s3!.bucket,
          accesskey: s3!.accessKeyId,
          secretkey: s3!.secretAccessKey,
          forcepathstyle: true,
          secure: s3!.endpoint.startsWith('https:'),
        },
      },
      http: { address: '0.0.0.0', port: '5000', auth: { bearer: { realm: auth!.realm, service: auth!.serviceId, cert: '/etc/zot/token.pem' } } },
      log: { level: 'info' },
    }),
    '/etc/zot/token.pem': auth!.publicKey,
  }),
  // The image is distroless: the health check is Zot's own, run without a shell.
  health: () => ({ command: ['/usr/bin/zot', 'healthcheck', '--insecure-skip-verify', CONFIG], shell: false }),
  url: (_, host) => `${host}:5000`,
}
