#!/usr/bin/env bun
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { DB_PATH } from '@cloudhatch/db/path'
import { NODE_CONFIG } from './consts/paths.const'
import { runAgent } from './services/agent.service'
import { readNodeConfig, saveNodeConfig } from './services/config.service'
import { installComponents, joinCluster, prepareNode, printPreflight } from './services/join.service'
import { status } from './services/status.service'
import { dataFiles, purge } from './services/uninstall.service'
import { nodeName } from './utils/node-name.util'
import { banner, finalCard } from './utils/screens.util'
import { endTasks, header, plan, setPlain, step, stop, summary } from './utils/tui.util'

const HELP = `Usage: cloudhatch <command>

Commands:
  serve                 Run the control plane (CLOUDHATCH_PORT, or CLOUDHATCH_HTTPS_PORT with a certificate),
                        and this machine's agent if setup gave it
                        the compute role; on a node that joined another control plane, run only its agent
  --plain               (any command) no colour or spinner; also under NO_COLOR or CI, or when not on a terminal
  init --non-interactive --admin-username <name> --cluster-name <name> [--roles control,compute]
                        Do the console's first-run setup from the command line, with the admin's password
                        in CLOUDHATCH_ADMIN_PASSWORD (as root when the roles include compute)
  setup-token           Print the one-time token that the console's first-run setup asks for, or say setup is done
                        (as root, on the machine where cloudhatch is installed); each run replaces the earlier token
  init --print-config   Print a commented config file with every install setting and its default
  config show           Print each install setting's value and where it came from
  prepare-node [component]
                        Install the node's components now, one line each, instead of when they're first needed: incus,
                        wireguard, qemu-img, object-store, dns, edge, metrics, logs (needs root)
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

// The install settings (InstallConfig in packages/installer): a flag, else its CLOUDHATCH_* variable, else the
// config file, else the default. The ones other code reads from the environment go there.
const { configFlags, configRows, configTemplate, defaultConfigFile, exportConfig, readConfigFile, resolveConfig, settingsHelp } =
  await import('@cloudhatch/installer/install-config')
const { values: configValues } = parseArgs({ args: process.argv.slice(2), options: configFlags(), strict: false, allowPositionals: true })
const configFile = String(configValues.config ?? defaultConfigFile())
const settings = (() => {
  try {
    const resolved = resolveConfig({ flags: configValues, env: process.env, file: readConfigFile(configFile) })
    exportConfig(resolved)
    return resolved
  } catch (error) {
    console.error((error as Error).message)
    process.exit(1)
  }
})()

// On macOS the node runs in a Lima VM, and the commands act on it (services/mac.service.ts).
if (process.platform === 'darwin') {
  const { runMac } = await import('./services/mac.service')
  process.exit(
    await runMac(process.argv.slice(2), undefined, settings.config).catch((error) => {
      console.error((error as Error).message)
      return 1
    }),
  )
}

/** The commands that act on the node, which run in the VM where the host takes the VM path. */
const VM_COMMANDS = new Set(['serve', 'init', 'join', 'status', 'preflight', 'support-bundle', 'stop', 'uninstall'])

// On a Linux host where the node's packages can't all be installed natively, the node runs in a Lima VM as
// on a Mac. An Incus given by CLOUDHATCH_INCUS_SOCKET (such as the tests' fake) keeps it on the host.
if (process.platform === 'linux' && VM_COMMANDS.has(process.argv[2] ?? '') && !process.env.CLOUDHATCH_INCUS_SOCKET && settings.config.path !== 'native') {
  const { describePath, hostPath } = await import('@cloudhatch/installer/host-path')
  const { machineFacts } = await import('@cloudhatch/installer/preflight')
  const { os, host } = machineFacts()
  const path = (() => {
    try {
      return settings.config.path === 'vm' ? { vm: 'the vm path is set' } : hostPath(os, host)
    } catch (error) {
      console.error((error as Error).message) // NixOS: its configuration installs Incus
      process.exit(1)
    }
  })()
  if ('vm' in path) {
    const { runMac } = await import('./services/mac.service')
    process.exit(
      await runMac(process.argv.slice(2), describePath(os, path), settings.config).catch((error) => {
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
        'print-config': { type: 'boolean' },
        ...(configFlags() as Record<never, never>), // typed by the schema in packages/installer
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
      // Each is optional: one that fails is a warning, and the control plane still starts.
      const { startOptional } = await import('./utils/optional.util')
      await startOptional('The object store (S3)', async () => (await import('@cloudhatch/installer/object-store')).prepareObjectStore())
      await startOptional('DNS (PowerDNS)', async () => (await import('@cloudhatch/installer/powerdns-install')).preparePowerDns())
      await startOptional('The edge (HAProxy)', async () => (await import('@cloudhatch/installer/haproxy-install')).prepareEdge())
      await startOptional('Metrics (VictoriaMetrics)', async () => (await import('@cloudhatch/installer/victoria-install')).prepareVictoriaMetrics())
      await startOptional('Logs (VictoriaLogs)', async () => (await import('@cloudhatch/installer/victoria-install')).prepareVictoriaLogs())
      await (await import('./services/serve.service')).serveControlPlane()
    }
  } else if (command === 'config' && token === 'show') {
    header(`Install settings: flags, then CLOUDHATCH_* variables, then ${configFile}, then defaults`)
    summary(configRows(settings))
  } else if (command === 'init') {
    if (values['print-config']) process.stdout.write(configTemplate())
    else if (!values['non-interactive']) {
      const start = await serviceStart() // adds the service file of a plain binary install, as root
      console.log(`Start cloudhatch with: ${start}`)
      console.log('Then open the console to set it up: get its one-time setup token with: sudo cloudhatch setup-token')
      console.log('For automation: cloudhatch init --non-interactive (see cloudhatch --help).')
    } else {
      // Loading the init service opens the database and its master key, which only root can read: say so, with the checks.
      const { initCluster, initInput } = await import('./services/init.service').catch(async (error) => {
        if (process.getuid?.() === 0) throw error
        banner((await import('../package.json')).version)
        printPreflight()
        throw stop('`cloudhatch init` needs root.', 'Run it again with sudo.')
      })
      const input = initInput(values)
      const started = Date.now()
      const { version } = await import('../package.json')
      banner(version)
      header(`cloudhatch init: ${input.clusterName}, roles ${input.roles.join(' and ')}`)
      plan([...(input.roles.includes('compute') ? ['Install Incus', 'Install WireGuard tools', 'Install qemu-img'] : []), 'Set up the cluster'])
      // Incus is installed now; the control plane sets it up as a cluster member once the node is on the overlay.
      if (input.roles.includes('compute')) {
        needsRoot()
        await prepareNode(settings.config.path === 'native')
      }
      const { admin } = await step('Set up the cluster', () => initCluster(input))
      endTasks()
      const { env } = await import('@cloudhatch/core/consts/env')
      finalCard({
        title: 'cloudhatch is set up',
        rows: [
          ['Cluster', input.clusterName],
          ['Console', localUrls(env)[0]!],
          ['Admin', admin.username],
        ],
        next: [await serviceStart(), 'journalctl -u cloudhatch -f', 'cloudhatch status'],
        docs: 'https://github.com/abappi19/cloudhatch',
        took: `${((Date.now() - started) / 1000).toFixed(1)}s`,
      })
    }
  } else if (command === 'prepare-node') {
    needsRoot()
    process.exitCode = (await installComponents(settings.config.path === 'native', undefined, token)) ? 1 : 0
  } else if (command === 'setup-token') {
    // Opens the database and its master key, which only root can read.
    if (process.getuid?.() !== 0) throw stop('`cloudhatch setup-token` needs root.', 'Run it again with sudo.')
    const token = await (await import('./services/init.service')).setupToken()
    console.log(token ?? 'Setup is already done.')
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
          ? `Deleted ${removed.join(', ')}. Backups and Incus with its instances stay; \`incus list --all-projects\` shows them.`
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
    const started = Date.now()
    banner((await import('../package.json')).version)
    plan(['Install Incus', 'Install WireGuard tools', 'Install qemu-img', 'Join the cluster'])
    await prepareNode(settings.config.path === 'native')
    const name = nodeName(values.name)
    const config = await step('Join the cluster', () => joinCluster(joinWith, name), 'Check the token, and that this machine can reach the control plane.')
    saveNodeConfig(NODE_CONFIG, config)
    endTasks()
    // The service's `serve` runs the agent from the saved config, so the install finishes here.
    finalCard({
      title: 'This node joined the cluster',
      rows: [
        ['Node', `${name} (${config.nodeId})`],
        ['Agent', new URL(config.url).origin],
      ],
      next: [await serviceStart(), 'cloudhatch status'],
      docs: 'https://github.com/abappi19/cloudhatch',
      took: `${((Date.now() - started) / 1000).toFixed(1)}s`,
    })
  } else if (command === 'agent') {
    needsRoot()
    runAgent(readNodeConfig(NODE_CONFIG), { onRenewed: (renewed) => saveNodeConfig(NODE_CONFIG, renewed) })
  } else {
    console.log(`${HELP}\n${settingsHelp()}`)
    process.exitCode = command && !values.help ? 1 : 0
  }
} catch (error) {
  if (!(error as { shown?: boolean }).shown) console.error((error as Error).message)
  process.exitCode = 1
}
