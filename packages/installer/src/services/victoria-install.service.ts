import { existsSync } from 'node:fs'
import logs from '../../../../vendor/victorialogs/1.55.0/manifest.json'
import metrics from '../../../../vendor/victoriametrics/1.157.0/manifest.json'
import { type InstallStep, runSteps } from './incus-install.service'
import { machineFacts } from './preflight.service'

/** What both Victoria manifests hold: a tarball per arch with one binary in it, the flags it runs with, and the URL the control plane reads. */
type Component = {
  name: string
  version: string
  files: Record<string, { url: string; sha256: string }>
  binary: string
  args: string[]
  env: Record<string, string>
}

const home = (c: Component) => `/opt/cloudhatch/${c.name}/${c.version}`
const unitName = (c: Component) => `cloudhatch-${c.name}`

/** The steps that install a Victoria component from its manifest and run it as a service of its own. */
export function victoriaSteps(c: Component, arch = machineFacts().arch): InstallStep[] {
  const file = c.files[`linux-${arch}`]
  if (!file) throw new Error(`${c.name} ${c.version} has no build for ${arch}.`)
  const unit = `[Unit]
Description=cloudhatch ${c.name} (${c.version})
After=network-online.target

[Service]
# Its own unprivileged user, made by systemd, owning only its state directory (/var/lib/cloudhatch/${c.name}).
DynamicUser=yes
StateDirectory=cloudhatch/${c.name}
StateDirectoryMode=0700
ExecStart=${home(c)}/${c.binary} ${c.args.join(' ')}
Restart=on-failure
NoNewPrivileges=yes
ProtectHome=yes

[Install]
WantedBy=multi-user.target
`
  return [
    { download: file.url, sha256: file.sha256, to: `${home(c)}/${c.name}.tar.gz` },
    { run: ['tar', '-xzf', `${home(c)}/${c.name}.tar.gz`, '-C', home(c), c.binary] },
    // The folders are made under cloudhatch's umask 077: open them so the service's dynamic user can run the binary.
    { run: ['chmod', '755', '/opt/cloudhatch', `/opt/cloudhatch/${c.name}`, home(c)] },
    { write: `/etc/systemd/system/${unitName(c)}.service`, content: unit },
    { run: ['systemctl', 'daemon-reload'] },
    { run: ['systemctl', 'enable', '--now', unitName(c)] },
  ]
}

const running = (c: Component) => Bun.spawnSync(['systemctl', 'is-active', '--quiet', unitName(c)]).success

/**
 * Gives this machine the component, as root: installed once, started again while it is down. Then sets the
 * URL the control plane reads in this process's environment, so call it before core's env loads. Not root: nothing.
 */
async function prepare(c: Component, isRunning = running) {
  if (process.getuid?.() !== 0) return
  if (!existsSync(`${home(c)}/${c.binary}`)) await runSteps(victoriaSteps(c))
  else if (!isRunning(c)) await runSteps([{ run: ['systemctl', 'restart', unitName(c)] }])
  for (const [name, value] of Object.entries(c.env)) process.env[name] ??= value
}

/** VictoriaMetrics, where instance and node metrics are stored. */
export const prepareVictoriaMetrics = () => prepare(metrics)
/** VictoriaLogs, where logs are stored. */
export const prepareVictoriaLogs = () => prepare(logs)
