#!/usr/bin/env bun
import { hostname } from 'node:os'
import { parseArgs } from 'node:util'
import { NODE_CONFIG } from './consts/node.const'
import { runAgent } from './services/agent.service'
import { readNodeConfig, saveNodeConfig } from './services/config.service'
import { joinCluster, prepareNode, printPreflight } from './services/join.service'

const HELP = `Usage: cloudhatch <command>

Commands:
  serve                 Run the control plane (the API) on CLOUDHATCH_PORT
  preflight             Check whether this machine can be a node
  join <token> [--name <name>]
                        Install and set up Incus if needed, join the cluster, and run the agent (needs root)
  agent                 Run the agent of a node that has joined (needs root)
`

const { positionals, values } = parseArgs({ allowPositionals: true, options: { name: { type: 'string' }, help: { type: 'boolean', short: 'h' } } })
const [command, token] = positionals
const needsRoot = () => {
  if (process.getuid?.() !== 0) throw new Error(`\`cloudhatch ${command}\` needs root: run it with sudo.`)
}

try {
  if (command === 'serve') await import('@cloudhatch/api/main')
  else if (command === 'preflight') process.exitCode = printPreflight() ? 0 : 1
  else if (command === 'join' && token) {
    needsRoot()
    await prepareNode()
    const name = (values.name ?? hostname()).toLowerCase().replace(/[^a-z0-9-]/g, '-')
    const config = await joinCluster(token, name)
    saveNodeConfig(NODE_CONFIG, config)
    console.log(`Joined as ${name} (${config.nodeId}). Running the agent.`)
    // ponytail: runs in the foreground until the packages' systemd unit runs `cloudhatch agent` (plan M9).
    runAgent(config)
  } else if (command === 'agent') {
    needsRoot()
    runAgent(readNodeConfig(NODE_CONFIG))
  } else {
    console.log(HELP)
    process.exitCode = command && !values.help ? 1 : 0
  }
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
