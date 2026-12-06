#!/usr/bin/env bun
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { DB_PATH } from '@cloudhatch/db/path'
import { NODE_CONFIG } from './consts/paths.const'
import { runAgent } from './services/agent.service'
import { readNodeConfig, saveNodeConfig } from './services/config.service'
import { joinCluster, prepareNode, printPreflight } from './services/join.service'
import { status } from './services/status.service'
import { dataFiles, purge } from './services/uninstall.service'
import { nodeName } from './utils/node-name.util'
import { header, setPlain, step, summary } from './utils/tui.util'

const HELP = `Usage: cloudhatch <command>

Commands:
  serve                 Run the control plane (CLOUDHATCH_PORT, or CLOUDHATCH_HTTPS_PORT with a certificate),
                        and this machine's agent if setup gave it
                        the compute role; on a node that joined another control plane, run only its agent
  --plain               (any command) no colour or spinner; also under NO_COLOR or CI, or when not on a terminal
  init --non-interactive --admin-username <name> --cluster-name <name> [--roles control,compute]
                        Do the console's first-run setup from the command line, with the admin's password
                        in CLOUDHATCH_ADMIN_PASSWORD (as root when the roles include compute)
  status                Say whether cloudhatch runs here, the cluster's name, and whether Incus is set up
  preflight             Check whether this machine can be a node
  join [--name <name>]  Install Incus if needed and join the cluster with the token in CLOUDHATCH_JOIN_TOKEN or
                        on stdin (needs root); the service's serve then runs the agent
  agent                 Run the agent of a node that has joined (needs root)
  restore <file>        Put a backup in place of the control plane's database (stop the service first); the
                        database it replaces is kept beside it
  support-bundle [file] Write a .tar.gz of this machine's state, with secrets taken out, to share when debugging
  uninstall [--purge]   Say how to remove cloudhatch; with --purge, delete its database and node config
                        (stop the service first). Incus and its instances stay
  plan, apply, stacks   Plan and apply YAML stacks through the API (cloudhatch plan --help)
  upgrade [--to <version>] [--yes]
                        Show what a release changes (migrations, changed defaults), then upgrade and restart;
                        upgrade the control plane first, then the nodes one at a time
`

// Stacks go through the API, the same on every platform (services/stacks-cli.service.ts).
if (['plan', 'apply', 'stacks'].includes(process.argv[2] ?? '')) {
  const { runStacksCli } = await import('./services/stacks-cli.service')
  process.exit(
    await runStacksCli(process.argv.slice(2)).catch((error) => {
      console.error((error as Error).message)
      return 1
    }),
  )
}

if (['--version', '-v', 'version'].includes(process.argv[2] ?? '')) {
  console.log((await import('../package.json')).version)
  process.exit(0)
}

if (process.argv[2] === 'upgrade') {
  const { runUpgrade } = await import('./services/upgrade.service')
  process.exit(
    await runUpgrade(process.argv.slice(3)).catch((error) => {
      console.error((error as Error).message)
      return 1
    }),
  )
}

// On macOS the node runs in a Lima VM, and the commands act on it (services/mac.service.ts).
if (process.platform === 'darwin') {
  const { runMac } = await import('./services/mac.service')
  process.exit(
    await runMac(process.argv.slice(2)).catch((error) => {
      console.error((error as Error).message)
      return 1
    }),
  )
}

/** The commands that act on the node, which run in the VM where the host takes the VM path. */
const VM_COMMANDS = new Set(['serve', 'init', 'join', 'status', 'preflight', 'support-bundle', 'stop', 'uninstall'])

// On a Linux host where the node's packages can't all be installed natively, the node runs in a Lima VM as
// on a Mac. An Incus given by CLOUDHATCH_INCUS_SOCKET (such as the tests' fake) keeps it on the host.
if (process.platform === 'linux' && VM_COMMANDS.has(process.argv[2] ?? '') && !process.env.CLOUDHATCH_INCUS_SOCKET) {
  const { describePath, hostPath } = await import('@cloudhatch/installer/host-path')
  const { machineFacts } = await import('@cloudhatch/installer/preflight')
  const { os, host } = machineFacts()
  const path = (() => {
    try {
      return hostPath(os, host)
    } catch (error) {
      console.error((error as Error).message) // NixOS: its configuration installs Incus
      process.exit(1)
    }
  })()
  if ('vm' in path) {
    const { runMac } = await import('./services/mac.service')
    process.exit(
      await runMac(process.argv.slice(2), describePath(os, path)).catch((error) => {
        console.error((error as Error).message)
        return 1
      }),
    )
  }
}

// A bad option is a message, not a stack trace.
const { positionals, values } = (() => {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        name: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        'non-interactive': { type: 'boolean' },
        'admin-username': { type: 'string' },
        'cluster-name': { type: 'string' },
        roles: { type: 'string' },
        purge: { type: 'boolean' },
        plain: { type: 'boolean' },
      },
    })
  } catch (error) {
    console.error(`${(error as Error).message} See cloudhatch --help.`)
    process.exit(1)
  }
})()
const [command, token] = positionals
if (values.plain) setPlain()
/** Where a control plane on this machine answers: plain HTTP before it has a certificate, HTTPS after. */
const localUrls = (env: { CLOUDHATCH_PORT: number; CLOUDHATCH_HTTPS_PORT: number }) => [
  `http://localhost:${env.CLOUDHATCH_PORT}`,
  `https://localhost:${env.CLOUDHATCH_HTTPS_PORT}`,
]
/** Adds the service file a plain binary install lacks (as root), and says how to start the service. */
const serviceStart = async () => {
  const { installOwnService, startCommand } = await import('@cloudhatch/installer/own-service')
  const { initSystem } = await import('@cloudhatch/installer/utils/init-system')
  return process.getuid?.() === 0 ? installOwnService() : startCommand(initSystem())
}
const needsRoot = () => {
  if (process.getuid?.() !== 0) throw new Error(`\`cloudhatch ${command}\` needs root: run it with sudo.`)
}

try {
  if (command === 'serve') {
    // A node that joined another control plane runs only its agent; otherwise this is the control plane.
    if (existsSync(NODE_CONFIG)) runAgent(readNodeConfig(NODE_CONFIG), { onRenewed: (renewed) => saveNodeConfig(NODE_CONFIG, renewed) })
    else {
      // Before core's env loads (serve.service): it makes the object store's admin key the env reads.
      await (await import('@cloudhatch/installer/object-store')).prepareObjectStore()
      await (await import('@cloudhatch/installer/powerdns-install')).preparePowerDns()
      await (await import('@cloudhatch/installer/haproxy-install')).prepareEdge()
      await (await import('./services/serve.service')).serveControlPlane()
    }
  } else if (command === 'init') {
    if (!values['non-interactive']) {
      console.log('Open the console to set up cloudhatch: the service prints its address and a one-time setup token (journalctl -u cloudhatch).')
      console.log('For automation: cloudhatch init --non-interactive (see cloudhatch --help).')
    } else {
      const { initCluster, initInput } = await import('./services/init.service')
      const input = initInput(values)
      header(`cloudhatch init: ${input.clusterName}, roles ${input.roles.join(' and ')}`)
      // Incus is installed now; the control plane sets it up as a cluster member once the node is on the overlay.
      if (input.roles.includes('compute')) {
        needsRoot()
        await prepareNode()
      }
      const { admin } = await step('Set up the cluster', () => initCluster(input))
      summary([
        ['Cluster', input.clusterName],
        ['Admin', admin.username],
        ['Next', await serviceStart()],
        ['Logs', 'journalctl -u cloudhatch'],
      ])
    }
  } else if (command === 'status') {
    const { env } = await import('@cloudhatch/core/consts/env')
    const { up, lines } = await status(localUrls(env), NODE_CONFIG)
    console.log(lines.join('\n'))
    process.exitCode = up ? 0 : 3 // 3: not running, as systemctl and init scripts say it
  } else if (command === 'uninstall') {
    const { env } = await import('@cloudhatch/core/consts/env')
    const files = dataFiles(DB_PATH, dirname(NODE_CONFIG))
    if (!values.purge) {
      console.log('Remove cloudhatch with your package manager: apt remove cloudhatch, dnf remove cloudhatch or brew uninstall cloudhatch.')
      console.log(`Then \`cloudhatch uninstall --purge\` deletes its data too: ${files.join(', ')}. Incus and its instances stay.`)
    } else {
      const removed = await purge(localUrls(env), files)
      console.log(
        removed.length
          ? `Deleted ${removed.join(', ')}. Backups and Incus with its instances stay; \`incus list\` shows them.`
          : 'There was no cloudhatch data to delete.',
      )
    }
  } else if (command === 'restore' && token) {
    const { env } = await import('@cloudhatch/core/consts/env')
    const { restoreBackup } = await import('./services/restore.service')
    const saved = await restoreBackup(localUrls(env), token, DB_PATH)
    console.log(
      `Restored ${token} to ${DB_PATH}.${saved ? ` The database it replaced is at ${saved}.` : ''} Start cloudhatch again: systemctl start cloudhatch`,
    )
  } else if (command === 'support-bundle') {
    const { env } = await import('@cloudhatch/core/consts/env')
    const { clusterHealthReport, collectBundle, writeBundle } = await import('./services/support-bundle.service')
    const { version } = await import('../package.json')
    const urls = localUrls(env)
    const onControlPlane = !existsSync(NODE_CONFIG) && existsSync(DB_PATH)
    const files = await collectBundle({
      version,
      nodeConfig: NODE_CONFIG,
      status: async () => (await status(urls, NODE_CONFIG)).lines.join('\n'),
      clusterHealth: onControlPlane ? () => clusterHealthReport(urls, env.CLOUDHATCH_ADMIN_TOKEN || undefined) : undefined,
    })
    console.log(`Wrote ${await writeBundle(files, token)}, with keys, tokens and passwords taken out. Share it with whoever helps you debug.`)
  } else if (command === 'preflight') process.exitCode = printPreflight() ? 0 : 1
  else if (command === 'join') {
    needsRoot()
    // Not from the command line, where other users' `ps` would see it.
    const joinWith = process.env.CLOUDHATCH_JOIN_TOKEN || (process.stdin.isTTY ? '' : (await Bun.stdin.text()).trim())
    if (!joinWith) throw new Error('Give the join token in CLOUDHATCH_JOIN_TOKEN or on stdin: the console shows the command.')
    await prepareNode()
    const name = nodeName(values.name)
    const config = await joinCluster(joinWith, name)
    saveNodeConfig(NODE_CONFIG, config)
    // The service's `serve` runs the agent from the saved config, so the install finishes here.
    console.log(`Joined as ${name} (${config.nodeId}). The cloudhatch service runs its agent; start it, or restart it if it runs: ${await serviceStart()}`)
  } else if (command === 'agent') {
    needsRoot()
    runAgent(readNodeConfig(NODE_CONFIG), { onRenewed: (renewed) => saveNodeConfig(NODE_CONFIG, renewed) })
  } else {
    console.log(HELP)
    process.exitCode = command && !values.help ? 1 : 0
  }
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
