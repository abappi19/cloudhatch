import '../types/text-file.type'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import manifest from '../../../../vendor/seaweedfs/4.56/manifest.json'
import runScript from '../../../../vendor/seaweedfs/4.56/run.sh' with { type: 'text' }
import { type InstallStep, runSteps } from './incus-install.service'
import { machineFacts } from './preflight.service'

/** The object store's secrets, root only: both the store's service and the control plane read it. */
export const OBJECT_STORE_ENV = process.env.CLOUDHATCH_OBJECT_STORE_ENV ?? '/etc/cloudhatch/object-store.env'
const HOME = `/opt/cloudhatch/seaweedfs/${manifest.version}`
const UNIT = 'cloudhatch-seaweedfs'

const secret = () => randomBytes(30).toString('base64url')
/** Each secret the object store runs with, and how a new one is made. */
const SECRETS = {
  /** The control plane's S3 key and secret. */
  CLOUDHATCH_S3_ADMIN_KEY: () => `CHS3${randomBytes(8).toString('hex').toUpperCase()}`,
  CLOUDHATCH_S3_ADMIN_SECRET: secret,
  /** Signs the JWTs the filer asks for on writes (the control plane's identity files) and on reads. */
  CLOUDHATCH_S3_FILER_JWT_KEY: secret,
  CLOUDHATCH_SEAWEEDFS_FILER_READ_JWT_KEY: secret,
  /** Sign the JWTs the volume servers ask for, which the master hands out with each file it assigns. */
  CLOUDHATCH_SEAWEEDFS_VOLUME_JWT_KEY: secret,
  CLOUDHATCH_SEAWEEDFS_VOLUME_READ_JWT_KEY: secret,
}
type Secrets = Record<keyof typeof SECRETS, string>

/**
 * The object store's secrets: made into `OBJECT_STORE_ENV` (root only) on the first install, and any a newer
 * release adds made on the next start; read back after. Puts them in this process's environment where
 * unset, so call it before core's env loads. Undefined where the file can't be made or read (not root).
 */
export function objectStoreKeys(path = OBJECT_STORE_ENV) {
  try {
    const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []
    const values = Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
    const missing = Object.entries(SECRETS).filter(([name]) => !values[name])
    if (missing.length) {
      for (const [name, make] of missing) values[name] = make()
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(
        path,
        Object.entries(values)
          .map(([name, value]) => `${name}=${value}\n`)
          .join(''),
        { mode: 0o600 },
      )
    }
    for (const [name, value] of Object.entries(values)) process.env[name] ??= value
    return values as Secrets
  } catch {
    return undefined
  }
}

/**
 * Lets the service's dynamic user reach run.sh and weed: the folders are made under cloudhatch's umask 077,
 * so they would be root's alone, and systemd fails with 203/EXEC.
 */
const OPEN_HOME: InstallStep = { run: ['chmod', '755', '/opt/cloudhatch', '/opt/cloudhatch/seaweedfs', HOME] }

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
    OPEN_HOME,
    { write: `/etc/systemd/system/${UNIT}.service`, content: unit },
    { run: ['systemctl', 'daemon-reload'] },
    { run: ['systemctl', 'enable', '--now', UNIT] },
  ]
}

/**
 * Gives this machine its object store: the key (into this process's environment too), then, as root,
 * SeaweedFS and its service, installed once and started again while it is down. Call it before core's env loads, so the control plane has the key.
 */
export async function prepareObjectStore(running = () => Bun.spawnSync(['systemctl', 'is-active', '--quiet', UNIT]).success) {
  objectStoreKeys()
  if (process.getuid?.() !== 0) return
  if (!existsSync(`${HOME}/${manifest.binary}`)) await runSteps(objectStoreSteps())
  // Installed but down, as an install with the folders closed left it: open them and start it again.
  else if (!running()) await runSteps([OPEN_HOME, { run: ['systemctl', 'restart', UNIT] }])
}
