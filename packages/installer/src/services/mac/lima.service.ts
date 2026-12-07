import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, statfsSync, writeFileSync } from 'node:fs'
import { availableParallelism, homedir, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { INSTALL_SCRIPT, LIMA, LOCAL_BUILD_HELP, LOCAL_INSTALL, VM_NAME } from '../../consts/lima.const'
import { limaTemplate } from '../../utils/lima-template.util'
import type { LinuxFacts, MacFacts, MacNode, VmSize } from '../../utils/mac-host.util'
import { fetchChecked } from '../incus-install.service'

/** Runs a command: with `inherit` its output goes to the terminal, otherwise it's returned. Tests pass a fake. */
export type Run = (argv: string[], opts?: { stdin?: string; inherit?: boolean }) => Promise<{ code: number; stdout: string }>

export const run: Run = async (argv, { stdin, inherit = false } = {}) => {
  const proc = Bun.spawn(argv, {
    stdin: stdin === undefined ? (inherit ? 'inherit' : 'ignore') : new Blob([stdin]),
    stdout: inherit ? 'inherit' : 'pipe',
    stderr: 'inherit',
  })
  const stdout = proc.stdout instanceof ReadableStream ? await new Response(proc.stdout).text() : ''
  return { code: await proc.exited, stdout }
}

const check = async (exec: Run, argv: string[], opts?: { stdin?: string; inherit?: boolean }) => {
  const result = await exec(argv, opts)
  if (result.code !== 0) throw new Error(`\`${argv.join(' ')}\` failed with exit code ${result.code}.`)
  return result.stdout
}

/** Reads the Mac's chip, macOS version, CPUs and memory. */
export async function macFacts(exec: Run = run): Promise<MacFacts> {
  const sysctl = async (name: string) => (await exec(['sysctl', '-n', name])).stdout.trim()
  return {
    brand: await sysctl('machdep.cpu.brand_string'),
    arm64: (await sysctl('hw.optional.arm64')) === '1',
    macos: (await check(exec, ['sw_vers', '-productVersion'])).trim(),
    cpus: availableParallelism(),
    memoryGb: Math.floor(totalmem() / 1024 ** 3),
    freeDiskGb: limaFreeDiskGb(),
  }
}

/** Free GiB on the volume where Lima keeps its VMs ($LIMA_HOME, else ~/.lima, else the home folder until that exists). */
export function limaFreeDiskGb() {
  const dir = process.env.LIMA_HOME || join(homedir(), '.lima')
  const disk = statfsSync(existsSync(dir) ? dir : homedir())
  return Math.floor((disk.bavail * disk.bsize) / 1024 ** 3)
}

/** Reads a Linux host's CPUs and memory, and whether this user can open /dev/kvm. */
export function linuxFacts(): LinuxFacts {
  let kvm = true
  try {
    accessSync('/dev/kvm', constants.R_OK | constants.W_OK)
  } catch {
    kvm = false
  }
  return { arm64: process.arch === 'arm64', cpus: availableParallelism(), memoryGb: Math.floor(totalmem() / 1024 ** 3), freeDiskGb: limaFreeDiskGb(), kvm }
}

/** Where Lima goes when it comes from the manifest rather than brew. */
const LOCAL_LIMA = join(homedir(), process.platform === 'darwin' ? 'Library/Application Support/cloudhatch' : '.local/share/cloudhatch', `lima-${LIMA.version}`)
const localLimactl = join(LOCAL_LIMA, 'bin/limactl')

/** The limactl to use, or undefined when Lima isn't installed. */
export const limactl = () => Bun.which('limactl') ?? (existsSync(localLimactl) ? localLimactl : undefined)

/** Returns limactl, installing Lima first if needed: with brew where it's there, else from the manifest's checked archive. */
export async function ensureLima(exec: Run = run) {
  const found = limactl()
  if (found) return found
  if (Bun.which('brew')) {
    await check(exec, ['brew', 'install', LIMA.brew], { inherit: true })
    const installed = Bun.which('limactl')
    if (installed) return installed
  }
  const download = LIMA.downloads[`${process.platform}-${process.arch}`]
  if (!download) throw new Error(`There is no Lima ${LIMA.version} download for ${process.platform}-${process.arch}.`)
  const archive = join(mkdtempSync(join(tmpdir(), 'cloudhatch-')), 'lima.tar.gz')
  writeFileSync(archive, await fetchChecked(download.url, download.sha256))
  mkdirSync(LOCAL_LIMA, { recursive: true })
  await check(exec, ['tar', '-xzf', archive, '-C', LOCAL_LIMA])
  return localLimactl
}

/** The VM's Lima status (`Running`, `Stopped`, `Broken`…), or `missing` when there is no VM. */
export async function vmStatus(lima: string, exec: Run = run) {
  // `limactl list --json` prints one JSON object per VM, a line each.
  const lines = (await check(exec, [lima, 'list', '--json'])).split('\n').filter(Boolean)
  const vm = lines.map((line) => JSON.parse(line) as { name: string; status: string }).find((v) => v.name === VM_NAME)
  return vm?.status ?? 'missing'
}

/** What gets the VM running from `status`: create it from the template, start it, or nothing. */
export function startSteps(status: string, lima: string, template: string) {
  if (status === 'missing') return [[lima, 'start', `--name=${VM_NAME}`, '--tty=false', template]]
  if (status === 'Stopped') return [[lima, 'start', '--tty=false', VM_NAME]]
  if (status === 'Running') return []
  throw new Error(`The cloudhatch VM is ${status}. \`limactl start ${VM_NAME}\` says why; \`cloudhatch uninstall --purge\` deletes it.`)
}

/** Puts a local build's Linux binary in the VM and runs it as the service: a local build has no release for install.sh. */
export async function installLocal(lima: string, binary: string, exec: Run = run) {
  if (!existsSync(binary)) throw new Error(`CLOUDHATCH_LOCAL_BINARY=${binary} doesn't exist. ${LOCAL_BUILD_HELP}`)
  await check(exec, [lima, 'copy', binary, `${VM_NAME}:/tmp/cloudhatch`], { inherit: true })
  await check(exec, inVm(lima, ['sudo', 'sh', '-c', LOCAL_INSTALL]), { inherit: true })
}

/** Creates or starts the VM, then installs the Linux cloudhatch of `version` in it (or upgrades it). Returns limactl. */
export async function startVm(node: MacNode, size: VmSize, { port, publicPorts }: { port: number; publicPorts: boolean }, version: string, exec: Run = run) {
  const lima = await ensureLima(exec)
  const status = await vmStatus(lima, exec)
  let template = ''
  if (status === 'missing') {
    template = join(mkdtempSync(join(tmpdir(), 'cloudhatch-')), `${VM_NAME}.yaml`)
    writeFileSync(template, JSON.stringify(limaTemplate(node, size, port, publicPorts), null, 2))
  }
  for (const step of startSteps(status, lima, template)) await check(exec, step, { inherit: true })
  if (process.env.CLOUDHATCH_LOCAL_BINARY) {
    await installLocal(lima, process.env.CLOUDHATCH_LOCAL_BINARY, exec)
    return lima
  }
  // Rerun on every start, so upgrading the Mac's cloudhatch upgrades the VM's to the same version.
  const install = `[ "$(dpkg-query -W -f='\${Version}' cloudhatch 2>/dev/null)" = "${version}" ] || curl -fsSL ${INSTALL_SCRIPT} | sh -s -- --version ${version}`
  await check(exec, inVm(lima, ['sudo', 'sh', '-c', install]), { inherit: true })
  return lima
}

/** Stops the VM if it runs. Returns whether it did. */
export async function stopVm(exec: Run = run) {
  const lima = limactl()
  if (!lima || (await vmStatus(lima, exec)) !== 'Running') return false
  await check(exec, [lima, 'stop', VM_NAME], { inherit: true })
  return true
}

/** Deletes the VM with everything in it. Returns whether there was one. */
export async function deleteVm(exec: Run = run) {
  const lima = limactl()
  if (!lima || (await vmStatus(lima, exec)) === 'missing') return false
  await check(exec, [lima, 'delete', '--force', VM_NAME], { inherit: true })
  return true
}

/** The command that runs `args` inside the VM. */
export const inVm = (lima: string, args: string[]) => [lima, 'shell', '--workdir', '/', VM_NAME, ...args]

/** The newest setup token the VM's cloudhatch printed, if it printed one. */
export async function vmSetupToken(lima: string, exec: Run = run) {
  const { stdout } = await exec(inVm(lima, ['sudo', 'journalctl', '-u', 'cloudhatch', '-o', 'cat', '--no-pager']))
  const lines = stdout.split('\n')
  const at = lines.findLastIndex((line) => line.includes('one-time setup token'))
  return at < 0
    ? undefined
    : lines
        .slice(at + 1)
        .find((line) => line.trim())
        ?.trim()
}
