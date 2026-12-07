import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, statfsSync, writeFileSync } from 'node:fs'
import { availableParallelism, homedir, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'
import { INSTALL_SCRIPT, LIMA, LOCAL_BUILD_HELP, LOCAL_INSTALL, VM_NAME, VPC_ROUTE } from '../../consts/lima.const'
import { limaTemplate } from '../../utils/lima-template.util'
import type { LinuxFacts, MacFacts, MacNode, VmSize } from '../../utils/mac-host.util'
import { fetchChecked } from '../incus-install.service'

/** Runs a command: with `inherit` its output goes to the terminal, otherwise it's returned. Tests pass a fake. */
export type Run = (argv: string[], opts?: { stdin?: string; inherit?: boolean }) => Promise<{ code: number; stdout: string; stderr?: string }>

export const run: Run = async (argv, { stdin, inherit = false } = {}) => {
  const proc = Bun.spawn(argv, {
    stdin: stdin === undefined ? (inherit ? 'inherit' : 'ignore') : new Blob([stdin]),
    stdout: inherit ? 'inherit' : 'pipe',
    stderr: inherit ? 'inherit' : 'pipe',
  })
  const [stdout, stderr] = await Promise.all([
    proc.stdout instanceof ReadableStream ? new Response(proc.stdout).text() : '',
    proc.stderr instanceof ReadableStream ? new Response(proc.stderr).text() : '',
  ])
  return { code: await proc.exited, stdout, stderr }
}

const check = async (exec: Run, argv: string[], opts?: { stdin?: string; inherit?: boolean }) => {
  const result = await exec(argv, opts)
  if (result.code !== 0) {
    // What the command printed, when it was captured, so the step that ran it can show why it failed.
    const output = `${result.stdout}\n${result.stderr ?? ''}`.trim().split('\n').slice(-15).join('\n')
    throw new Error(`\`${argv.join(' ')}\` failed with exit code ${result.code}.${output ? `\n${output}` : ''}`)
  }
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

/** Puts a local build's Linux binary in the VM and installs its service, without starting it: a local build has no release for install.sh. */
export async function installLocal(lima: string, binary: string, exec: Run = run) {
  if (!existsSync(binary)) throw new Error(`CLOUDHATCH_LOCAL_BINARY=${binary} doesn't exist. ${LOCAL_BUILD_HELP}`)
  await check(exec, [lima, 'copy', binary, `${VM_NAME}:/tmp/cloudhatch`], { inherit: true })
  await check(exec, inVm(lima, ['sudo', 'sh', '-c', LOCAL_INSTALL]), { inherit: true })
}

/** Starts (or restarts) the VM's cloudhatch service. */
export const startService = (lima: string, exec: Run = run) => check(exec, inVm(lima, ['sudo', 'systemctl', 'restart', 'cloudhatch']), { inherit: true })

/** Installs the Linux cloudhatch of `version` in the VM (or upgrades it), which starts its service. Rerun on every start, so upgrading the Mac's cloudhatch upgrades the VM's to the same version. */
export async function installRelease(lima: string, version: string, exec: Run = run) {
  const install = `[ "$(dpkg-query -W -f='\${Version}' cloudhatch 2>/dev/null)" = "${version}" ] || curl -fsSL ${INSTALL_SCRIPT} | sh -s -- --version ${version}`
  await check(exec, inVm(lima, ['sudo', 'sh', '-c', install]), { inherit: true })
}

/** Creates the VM from the template, or starts it, unless it already runs. */
export async function bootVm(lima: string, node: MacNode, size: VmSize, { port, publicPorts }: { port: number; publicPorts: boolean }, exec: Run = run) {
  const status = await vmStatus(lima, exec)
  let template = ''
  if (status === 'missing') {
    template = join(mkdtempSync(join(tmpdir(), 'cloudhatch-')), `${VM_NAME}.yaml`)
    writeFileSync(template, JSON.stringify(limaTemplate(node, size, port, publicPorts), null, 2))
  }
  for (const step of startSteps(status, lima, template)) await check(exec, step, { inherit: true })
}

/**
 * Creates or starts the VM, then installs cloudhatch in it. A local build installs the node's components first and starts
 * the service after (both run apt, and a service started meanwhile waits on its lock). Returns limactl.
 */
export async function startVm(node: MacNode, size: VmSize, opts: { port: number; publicPorts: boolean }, version: string, exec: Run = run) {
  const lima = await ensureLima(exec)
  await bootVm(lima, node, size, opts, exec)
  const local = process.env.CLOUDHATCH_LOCAL_BINARY
  if (!local) await installRelease(lima, version, exec)
  else {
    await installLocal(lima, local, exec)
    await exec(inVm(lima, ['sudo', 'cloudhatch', 'prepare-node']), { inherit: true })
    await startService(lima, exec)
  }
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

/** The VM's one-time setup token (a new one, so serve mustn't mint another after it), or undefined once setup is done. */
export async function vmSetupToken(lima: string, exec: Run = run) {
  const out = (await check(exec, inVm(lima, ['sudo', 'cloudhatch', 'setup-token']))).trim()
  return out.startsWith('Setup is already done') ? undefined : out
}

/** The VM's address on its Mac-reachable interface (lima0), or undefined when the VM has none (made before it had one). */
export async function vmAddress(lima: string, exec: Run = run) {
  const out = (await exec(inVm(lima, ['ip', '-4', '-o', 'addr', 'show', 'dev', 'lima0']))).stdout
  return /inet (\d+\.\d+\.\d+\.\d+)\//.exec(out)?.[1]
}

/** The command that sends the VPC range from the Mac to the VM. */
export const routeCommand = (address: string) => ['sudo', 'route', '-n', 'add', '-net', VPC_ROUTE, address]

/**
 * Lets the Mac reach the instances by their private addresses, as if they were on this machine: a route
 * for the VPC range through the VM, which sudo asks for once per boot. Returns the line to print:
 * what it did, or the command to run (and why) when it couldn't.
 */
export async function routeVpcs(lima: string, exec: Run = run) {
  const address = await vmAddress(lima, exec)
  if (!address)
    return `The VM has no Mac-reachable address, so instances can't be reached from this Mac. Delete it (cloudhatch uninstall --purge) and run serve again to make it with one.`
  const current = (await exec(['route', '-n', 'get', VPC_ROUTE.split('/')[0]!])).stdout
  if (current.includes(`gateway: ${address}`)) return `Instances' private addresses (${VPC_ROUTE}) are reachable from this Mac through the VM at ${address}.`
  const add = routeCommand(address)
  const result = await exec(add, { inherit: true })
  return result.code === 0
    ? `Instances' private addresses (${VPC_ROUTE}) are now reachable from this Mac through the VM at ${address}.`
    : `To reach instances by their private addresses from this Mac, run: ${add.join(' ')}`
}
