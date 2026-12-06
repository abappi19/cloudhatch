import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import manifest from '../../../../vendor/seaweedfs/4.56/manifest.json'
import runScript from '../../../../vendor/seaweedfs/4.56/run.sh' with { type: 'text' }
import { type InstallStep, runSteps } from './incus-install.service'
import { machineFacts } from './preflight.service'

/** The control plane's key on the object store, root only: both the store's service and the control plane read it. */
export const OBJECT_STORE_ENV = process.env.CLOUDHATCH_OBJECT_STORE_ENV ?? '/etc/cloudhatch/object-store.env'
const HOME = `/opt/cloudhatch/seaweedfs/${manifest.version}`
const UNIT = 'cloudhatch-seaweedfs'

/**
 * The control plane's S3 key and secret on the object store: made on the first install into
 * `OBJECT_STORE_ENV`, read back after. Puts them in this process's environment where unset, so call it
 * before core's env loads. Undefined where the file can't be made or read (not root).
 */
export function objectStoreKeys(path = OBJECT_STORE_ENV) {
  try {
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true })
      const key = `CHS3${randomBytes(8).toString('hex').toUpperCase()}`
      const secret = randomBytes(30).toString('base64url')
      // wx: when two processes race on the first start, the second keeps the first one's key.
      writeFileSync(path, `CLOUDHATCH_S3_ADMIN_KEY=${key}\nCLOUDHATCH_S3_ADMIN_SECRET=${secret}\n`, { mode: 0o600, flag: 'wx' })
    }
    const values = Object.fromEntries(
      readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    ) as { CLOUDHATCH_S3_ADMIN_KEY: string; CLOUDHATCH_S3_ADMIN_SECRET: string }
    for (const [name, value] of Object.entries(values)) process.env[name] ??= value
    return values
  } catch {
    return undefined
  }
}

/** The steps that install SeaweedFS from its manifest and run it as a service with the key in `OBJECT_STORE_ENV`. */
export function objectStoreSteps(arch = machineFacts().arch): InstallStep[] {
  const file = manifest.files[`linux-${arch}` as keyof typeof manifest.files]
  if (!file) throw new Error(`SeaweedFS ${manifest.version} has no build for ${arch}.`)
  const unit = `[Unit]
Description=cloudhatch object storage (SeaweedFS ${manifest.version})
After=network-online.target

[Service]
# Its own unprivileged user, made by systemd, owning only its state directory (/var/lib/cloudhatch/seaweedfs).
DynamicUser=yes
StateDirectory=cloudhatch/seaweedfs
StateDirectoryMode=0700
WorkingDirectory=%S/cloudhatch/seaweedfs
EnvironmentFile=${OBJECT_STORE_ENV}
Environment=CLOUDHATCH_SEAWEEDFS_DIR=%S/cloudhatch/seaweedfs
ExecStart=${HOME}/run.sh
Restart=on-failure
NoNewPrivileges=yes
ProtectHome=yes

[Install]
WantedBy=multi-user.target
`
  return [
    { download: file.url, sha256: file.sha256, to: `${HOME}/weed.tar.gz` },
    { run: ['tar', '-xzf', `${HOME}/weed.tar.gz`, '-C', HOME, manifest.binary] },
    { write: `${HOME}/run.sh`, content: runScript },
    { run: ['chmod', '755', `${HOME}/run.sh`] },
    { write: `/etc/systemd/system/${UNIT}.service`, content: unit },
    { run: ['systemctl', 'daemon-reload'] },
    { run: ['systemctl', 'enable', '--now', UNIT] },
  ]
}

/**
 * Gives this machine its object store: the key (into this process's environment too), then, as root and
 * once, SeaweedFS and its service. Call it before core's env loads, so the control plane has the key.
 */
export async function prepareObjectStore() {
  objectStoreKeys()
  if (process.getuid?.() === 0 && !existsSync(`${HOME}/${manifest.binary}`)) await runSteps(objectStoreSteps())
}
