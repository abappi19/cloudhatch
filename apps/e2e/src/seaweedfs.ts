import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { until } from './stack'

// S3 needs a real object store. With CLOUDHATCH_TEST_SEAWEEDFS=1 and CLOUDHATCH_SEAWEEDFS_BIN set to a `weed`
// binary (vendor/seaweedfs/<version>/manifest.json), this starts SeaweedFS through our run script on its
// default ports, then cloudhatch serve against it. Skipped otherwise.
const RUN = new URL('../../../vendor/seaweedfs/4.56/run.sh', import.meta.url).pathname
const weed = process.env.CLOUDHATCH_SEAWEEDFS_BIN
export const seaweedfsEnabled = process.env.CLOUDHATCH_TEST_SEAWEEDFS === '1' && Boolean(weed && existsSync(weed))
export const S3 = 'http://127.0.0.1:8333'

export async function startSeaweedfs() {
  const dir = mkdtempSync(join(tmpdir(), 'cloudhatch-seaweedfs-'))
  const secret = () => crypto.randomUUID().replaceAll('-', '')
  const keys = {
    CLOUDHATCH_S3_ADMIN_KEY: `CHS3${secret().slice(0, 16).toUpperCase()}`,
    CLOUDHATCH_S3_ADMIN_SECRET: secret(),
    CLOUDHATCH_S3_FILER_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY: secret(),
    CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY: secret(),
  }
  const proc = Bun.spawn(['sh', RUN], {
    env: { ...process.env, ...keys, CLOUDHATCH_SEAWEEDFS_BIN: weed, CLOUDHATCH_SEAWEEDFS_DIR: dir },
    stdout: 'ignore',
    stderr: 'ignore',
  })
  afterAll(async () => {
    proc.kill()
    await proc.exited
    rmSync(dir, { recursive: true, force: true })
  })
  await until(
    () =>
      fetch(S3).then(
        () => true,
        () => false,
      ),
    'SeaweedFS to answer',
    60_000,
  )
  // cloudhatch serve reads the same keys from its environment, as the installer's env file gives them.
  Object.assign(process.env, keys, { CLOUDHATCH_S3_URL: S3, CLOUDHATCH_S3_FILER_URL: 'http://127.0.0.1:8888' })
}
