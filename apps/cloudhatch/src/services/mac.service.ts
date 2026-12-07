import { existsSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { deleteVm, inVm, limactl, linuxFacts, macFacts, run, startVm, stopVm, routeVpcs, vmSetupToken, vmStatus } from '@cloudhatch/installer/mac/lima'
import { VM_NAME } from '@cloudhatch/installer/consts/lima'
import { qemuSteps } from '@cloudhatch/installer/host-path'
import type { InstallConfig } from '@cloudhatch/installer/schemas/install-config'
import { runSteps } from '@cloudhatch/installer/incus-install'
import { parseOsRelease } from '@cloudhatch/installer/utils/os-release'
import { LINUX_HEADROOM, linuxNode, MAC_HEADROOM, macNode, vmSize } from '@cloudhatch/installer/utils/mac-host'
import { version } from '../../package.json'

const HELP = `Usage: cloudhatch <command>

On a Mac, cloudhatch runs its node in a Lima VM (Debian 13) and forwards the console to this Mac.

Commands:
  serve [--cpus <n>] [--memory <GiB>] [--disk <GiB>] [--port <port>] [--public]
                        Start the VM (creating it the first time) with cloudhatch installed in it, and keep it running until stopped
                        (brew services start cloudhatch runs this). The size applies when the VM is created:
                        by default all this Mac's CPUs, its memory less max(4 GiB, 25%), and 80% of the free disk
                        (at least 100 GiB, a sparse image), and the console on port 8080.
                        With --public (also set at creation), ports 80 and 443 (load balancers and sites) are open to the network
  init --non-interactive …
                        Start the VM and run the first-run setup in it (cloudhatch init --help inside the VM)
  setup-token           Print the one-time token the console's first-run setup asks for
  prepare-node          Install Incus, WireGuard tools and qemu-img in the VM now (a local build does this at serve)
  join [--name <name>]  Start the VM and join it to the cluster whose token is in CLOUDHATCH_JOIN_TOKEN
  status                Say whether the VM runs, what node this Mac can be, and cloudhatch's status in the VM
  preflight             Say what node this Mac can be: VMs and containers, or containers only
  support-bundle [file] Write a .tar.gz of the node's state, with secrets taken out, to share when debugging
  stop                  Stop the VM
  uninstall [--purge]   Say how to remove cloudhatch; with --purge, delete the VM with its instances and data
`

/**
 * `cloudhatch` on macOS: the same commands as on Linux, acting on the Lima VM that runs the node. Also on a
 * Linux host with no native packages for the node (`linux` says why), where the VM runs on QEMU and KVM.
 * Returns the exit code.
 */
export async function runMac(argv: string[], linux?: string, config?: InstallConfig) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      cpus: { type: 'string' },
      memory: { type: 'string' },
      disk: { type: 'string' },
      port: { type: 'string' },
      public: { type: 'boolean' },
      purge: { type: 'boolean' },
    },
  })
  const [command] = positionals
  const port = Number(values.port ?? config?.ports.console ?? 8080)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be a port number.')
  if (linux && process.getuid?.() === 0) throw new Error('Run cloudhatch without sudo here: Lima runs the node’s VM as your own user.')
  const facts = linux ? linuxFacts() : await macFacts()
  const node = 'kvm' in facts ? linuxNode(facts) : macNode(facts)
  const service = linux ? 'cloudhatch serve' : 'brew services start cloudhatch'
  // The flags here, else the install settings (InstallConfig: variables and the config file).
  const flag = (name: 'cpus' | 'memory' | 'disk') => (values[name] as string | undefined) ?? (config?.[name] === undefined ? undefined : String(config[name]))
  const size = vmSize(facts, { cpus: flag('cpus'), memory: flag('memory'), disk: flag('disk') }, linux ? LINUX_HEADROOM : MAC_HEADROOM)
  const publicPorts = values.public === true || config?.public === true
  // On Linux, Lima runs the VM with QEMU: install it from the distro, with sudo, when it's missing.
  const qemu = () => (linux ? qemuSteps(parseOsRelease(existsSync('/etc/os-release') ? readFileSync('/etc/os-release', 'utf8') : ''), node.arch) : [])
  const start = async () => {
    if (linux) {
      console.log(`${linux}. Distro packages, where they exist, avoid the VM's overhead.`)
      const steps = qemu()
      if (steps.length) {
        console.log('Installing QEMU for the VM, which needs sudo:')
        await runSteps(steps.map((step) => ('run' in step ? { ...step, run: ['sudo', ...step.run] } : step)))
      }
    }
    console.log(`VM: ${size.cpus} CPUs, ${size.memoryGib} GiB memory, ${size.diskGib} GiB disk (--cpus, --memory and --disk change them when it is created).`)
    return startVm(node, size, { port, publicPorts }, version)
  }
  const shell = async (lima: string, args: string[], stdin?: string) => (await run(inVm(lima, args), { inherit: true, stdin })).code

  if (command === 'preflight') {
    if (linux) {
      console.log(`! host: ${linux}`)
      try {
        const steps = qemu()
        console.log(
          steps.length
            ? `! qemu: missing; serve installs it with sudo: ${steps.map((s) => ('run' in s ? s.run.join(' ') : '')).join('; ')}`
            : '✓ qemu: installed',
        )
      } catch (error) {
        console.log(`✗ qemu: ${(error as Error).message}`)
      }
    }
    console.log(`${node.nested ? '✓' : '!'} node: ${node.detail}`)
    console.log(`${limactl() ? '✓' : '!'} lima: ${limactl() ?? 'not installed yet; serve installs it'}`)
    return 0
  }
  if (command === 'serve') {
    console.log(`Node: ${node.detail}`)
    const lima = await start()
    console.log(`The console is at http://localhost:${port}`)
    if (publicPorts)
      console.log(
        'Ports 80 and 443 on this Mac reach the VM from the network, so other machines can reach its load balancers and sites (set when the VM is created).',
      )
    console.log(await routeVpcs(lima))
    // A local build installs the node's components now, one line each, so they aren't missing at the first setup.
    if (process.env.CLOUDHATCH_LOCAL_BINARY) await shell(lima, ['sudo', 'cloudhatch', 'prepare-node'])
    if (!process.env.CLOUDHATCH_LOCAL_BINARY) console.log('To finish the setup, get the one-time setup token with: cloudhatch setup-token')
    else {
      // A local build isn't on the PATH, so show the token (the VM's service doesn't log one) and the command that works from the source.
      const token = await vmSetupToken(lima)
      if (token) console.log(`Finish setting up cloudhatch at http://localhost:${port} with this one-time setup token:\n\n  ${token}\n`)
      console.log('For a new token later, run in apps/cloudhatch: bun src/main.ts setup-token')
    }
    // Stays up for launchd while the VM runs; stopping the service stops the VM.
    await new Promise((resolve) => ['SIGTERM', 'SIGINT'].forEach((signal) => process.once(signal, resolve)))
    await stopVm()
    return 0
  }
  const joinToken = process.env.CLOUDHATCH_JOIN_TOKEN ?? positionals[1]
  if (command === 'init' || (command === 'join' && joinToken)) {
    const lima = await start()
    // The admin's password or the join token goes in through stdin, so it never shows in a process list.
    const [name, secret] = command === 'join' ? ['CLOUDHATCH_JOIN_TOKEN', joinToken] : ['CLOUDHATCH_ADMIN_PASSWORD', process.env.CLOUDHATCH_ADMIN_PASSWORD]
    const args = argv.filter((arg) => arg !== joinToken)
    const code = await shell(lima, ['sudo', 'sh', '-c', `${name}="$(cat)" exec cloudhatch "$@"`, 'sh', ...args], secret ?? '')
    return code || (await shell(lima, ['sudo', 'systemctl', 'restart', 'cloudhatch']))
  }
  if (command === 'status') {
    const lima = limactl()
    const status = lima ? await vmStatus(lima) : 'missing'
    console.log(`Node: ${node.detail}`)
    console.log(`VM ${status === 'missing' ? `not created yet: ${service}` : status}`)
    if (!lima || status !== 'Running') return 3
    return shell(lima, ['sudo', 'cloudhatch', 'status'])
  }
  if (command === 'prepare-node') {
    const lima = limactl()
    if (!lima || (await vmStatus(lima)) !== 'Running') throw new Error(`The VM is not running: ${service}`)
    return shell(lima, ['sudo', 'cloudhatch', 'prepare-node'])
  }
  if (command === 'setup-token') {
    const lima = limactl()
    if (!lima || (await vmStatus(lima)) !== 'Running') throw new Error(`The VM is not running: ${service}`)
    return shell(lima, ['sudo', 'cloudhatch', 'setup-token'])
  }
  if (command === 'support-bundle') {
    // Made inside the VM, where the node runs, then copied out to this Mac.
    const lima = limactl()
    if (!lima || (await vmStatus(lima)) !== 'Running') throw new Error(`The VM is not running: ${service}`)
    const inside = '/tmp/cloudhatch-support.tar.gz'
    const code = await shell(lima, ['sudo', 'cloudhatch', 'support-bundle', inside])
    const out = positionals[1] ?? `cloudhatch-support-${new Date().toISOString().replaceAll(':', '')}.tar.gz`
    return code || (await run([lima, 'copy', `${VM_NAME}:${inside}`, out], { inherit: true })).code
  }
  if (command === 'stop') {
    console.log((await stopVm()) ? `Stopped the VM.${linux ? '' : ' brew services stop cloudhatch keeps it stopped.'}` : "The VM isn't running.")
    return 0
  }
  if (command === 'uninstall') {
    if (!values.purge) {
      console.log(linux ? 'Remove cloudhatch with your package manager.' : 'Remove cloudhatch with brew uninstall cloudhatch.')
      console.log('Then `cloudhatch uninstall --purge` deletes its VM, with every instance, volume and bucket in it.')
      return 0
    }
    const lima = limactl()
    if (lima && (await vmStatus(lima)) === 'Running')
      throw new Error(`The VM is still running. Stop it first: ${linux ? 'cloudhatch stop' : 'brew services stop cloudhatch'}`)
    console.log((await deleteVm()) ? 'Deleted the cloudhatch VM and everything in it.' : 'There was no cloudhatch VM to delete.')
    return 0
  }
  console.log(HELP)
  return command && !values.help ? 1 : 0
}
