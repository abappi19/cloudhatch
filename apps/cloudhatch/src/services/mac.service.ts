import { parseArgs } from 'node:util'
import { deleteVm, inVm, limactl, macFacts, run, startVm, stopVm, vmSetupToken, vmStatus } from '@cloudhatch/installer/mac/lima'
import { VM_NAME } from '@cloudhatch/installer/consts/lima'
import { macNode, vmSize } from '@cloudhatch/installer/utils/mac-host'
import { version } from '../../package.json'

const HELP = `Usage: cloudhatch <command>

On a Mac, cloudhatch runs its node in a Lima VM (Debian 13) and forwards the console to this Mac.

Commands:
  serve [--cpus <n>] [--memory <GiB>] [--disk <GiB>] [--port <port>] [--public]
                        Start the VM (creating it the first time) with cloudhatch installed in it, and keep it running until stopped
                        (brew services start cloudhatch runs this). The size applies when the VM is created:
                        by default half this Mac's CPUs and memory and a 100 GiB disk, and the console on port 8080.
                        With --public (also set at creation), ports 80 and 443 (load balancers and sites) are open to the network
  init --non-interactive …
                        Start the VM and run the first-run setup in it (cloudhatch init --help inside the VM)
  join [--name <name>]  Start the VM and join it to the cluster whose token is in CLOUDHATCH_JOIN_TOKEN
  status                Say whether the VM runs, what node this Mac can be, and cloudhatch's status in the VM
  preflight             Say what node this Mac can be: VMs and containers, or containers only
  support-bundle [file] Write a .tar.gz of the node's state, with secrets taken out, to share when debugging
  stop                  Stop the VM
  uninstall [--purge]   Say how to remove cloudhatch; with --purge, delete the VM with its instances and data
`

/** `cloudhatch` on macOS: the same commands as on Linux, acting on the Lima VM that runs the node. Returns the exit code. */
export async function runMac(argv: string[]) {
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
  const port = Number(values.port ?? 8080)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port must be a port number.')
  const facts = await macFacts()
  const node = macNode(facts)
  const start = () => startVm(node, vmSize(facts, values as Record<string, string>), { port, publicPorts: values.public === true }, version)
  const shell = async (lima: string, args: string[], stdin?: string) => (await run(inVm(lima, args), { inherit: true, stdin })).code

  if (command === 'preflight') {
    console.log(`${node.nested ? '✓' : '!'} node: ${node.detail}`)
    console.log(`${limactl() ? '✓' : '!'} lima: ${limactl() ?? 'not installed yet; serve installs it'}`)
    return 0
  }
  if (command === 'serve') {
    console.log(`Node: ${node.detail}`)
    const lima = await start()
    console.log(`The console is at http://localhost:${port}`)
    if (values.public)
      console.log(
        'Ports 80 and 443 on this Mac reach the VM from the network, so other machines can reach its load balancers and sites (set when the VM is created).',
      )
    const token = await vmSetupToken(lima)
    if (token) console.log(`Finish setting up cloudhatch there with this one-time setup token:\n\n  ${token}\n`)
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
    console.log(`VM ${status === 'missing' ? 'not created yet: brew services start cloudhatch' : status}`)
    if (!lima || status !== 'Running') return 3
    const code = await shell(lima, ['sudo', 'cloudhatch', 'status'])
    const token = code === 0 ? await vmSetupToken(lima) : undefined
    if (token) console.log(`Setup token for http://localhost:${port}: ${token}`)
    return code
  }
  if (command === 'support-bundle') {
    // Made inside the VM, where the node runs, then copied out to this Mac.
    const lima = limactl()
    if (!lima || (await vmStatus(lima)) !== 'Running') throw new Error('The VM is not running: brew services start cloudhatch')
    const inside = '/tmp/cloudhatch-support.tar.gz'
    const code = await shell(lima, ['sudo', 'cloudhatch', 'support-bundle', inside])
    const out = positionals[1] ?? `cloudhatch-support-${new Date().toISOString().replaceAll(':', '')}.tar.gz`
    return code || (await run([lima, 'copy', `${VM_NAME}:${inside}`, out], { inherit: true })).code
  }
  if (command === 'stop') {
    console.log((await stopVm()) ? 'Stopped the VM. brew services stop cloudhatch keeps it stopped.' : "The VM isn't running.")
    return 0
  }
  if (command === 'uninstall') {
    if (!values.purge) {
      console.log('Remove cloudhatch with brew uninstall cloudhatch.')
      console.log('Then `cloudhatch uninstall --purge` deletes its VM, with every instance, volume and bucket in it.')
      return 0
    }
    const lima = limactl()
    if (lima && (await vmStatus(lima)) === 'Running') throw new Error('The VM is still running. Stop it first: brew services stop cloudhatch')
    console.log((await deleteVm()) ? 'Deleted the cloudhatch VM and everything in it.' : 'There was no cloudhatch VM to delete.')
    return 0
  }
  console.log(HELP)
  return command && !values.help ? 1 : 0
}
