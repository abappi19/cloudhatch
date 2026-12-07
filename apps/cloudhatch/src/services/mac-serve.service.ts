import { homedir } from 'node:os'
import { join } from 'node:path'
import { VM_NAME } from '@cloudhatch/installer/consts/lima'
import { bootVm, ensureLima, inVm, installLocal, installRelease, routeVpcs, run, startService, vmSetupToken, type Run } from '@cloudhatch/installer/mac/lima'
import type { MacNode, VmSize } from '@cloudhatch/installer/utils/mac-host'
import { COMPONENTS } from '../consts/components.const'
import { banner, finalCard } from '../utils/screens.util'
import { endTasks, header, info, plain, plan, step } from '../utils/tui.util'

export type ServeVmOptions = {
  node: MacNode
  size: VmSize
  port: number
  publicPorts: boolean
  version: string
  /** A Linux build of cloudhatch to put in the VM (CLOUDHATCH_LOCAL_BINARY), instead of the release. */
  local?: string
  exec?: Run
  /** Finds limactl, or installs it. */
  lima?: (exec: Run) => Promise<string>
  /** Whether the console answers. */
  ready?: () => Promise<boolean>
  waitMs?: number
  pollMs?: number
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Runs `prepare-node` for one component in the VM, and fails with what it printed. */
const component = (exec: Run, lima: string, id: string, inherit: boolean) => async () => {
  const result = await exec(inVm(lima, ['sudo', 'cloudhatch', 'prepare-node', id]), { inherit })
  if (result.code !== 0) throw new Error(`${result.stdout}\n${result.stderr ?? ''}`.trim() || `prepare-node ${id} failed with exit code ${result.code}.`)
}

/**
 * The Mac's `serve`: every step of getting the node running, in order, as one screen: the plan up front, each step
 * behind a spinner with its output kept for a failure (streamed with --plain, in CI or off a terminal), and the
 * components before the service. Returns what the final card needs, or undefined when a step failed (it showed why).
 */
export async function serveVm(o: ServeVmOptions) {
  const exec = o.exec ?? run
  // On a terminal a step's output is captured and shown only if it fails; plain output streams it.
  const quiet: Run = (argv, opts) => exec(argv, { ...opts, inherit: opts?.inherit && plain() })
  const url = `http://localhost:${o.port}`
  const ready = o.ready ?? (async () => (await fetch(`${url}/v1/setup`).catch(() => undefined))?.ok === true)
  const started = Date.now()
  const { size, local } = o

  banner(o.version)
  header(`Setting up cloudhatch on this Mac (${o.node.detail})`)
  info(
    `Your cloud runs inside a Debian 13 Linux VM on this Mac. It takes ${size.cpus} CPUs and ${size.memoryGib} GiB of memory, and its ${size.diskGib} GiB disk grows only as it fills.`,
  )
  info('The first run downloads the VM image and takes a few minutes. Press Ctrl-C at any time; it stops the VM too.')
  if (process.stdin.isTTY) {
    // sudo asks here, before the list starts moving, so the prompt isn't drawn over; the route step uses the password it caches.
    info('cloudhatch needs your password once, so this Mac can reach instances by their private addresses (it adds a network route).')
    await exec(['sudo', '-v'], { inherit: true })
  }

  const titles = {
    mac: 'Check this Mac',
    lima: 'Install Lima, which runs the VM',
    vm: 'Start the VM (Debian 13)',
    install: local ? 'Copy cloudhatch into the VM' : `Install cloudhatch ${o.version} in the VM (it sets up its own components)`,
    route: 'Let this Mac reach instances (adds a network route)',
    service: 'Start the cloudhatch service',
    wait: `Wait for the console at ${url}`,
  }
  const parts = COMPONENTS.map((c) => ({ id: c.id, title: `${c.name}: ${c.why}` }))
  plan([
    titles.mac,
    titles.lima,
    titles.vm,
    titles.install,
    ...(local ? parts.map((p) => p.title) : []),
    titles.route,
    ...(local ? [titles.service] : []),
    titles.wait,
  ])

  try {
    await step(titles.mac, () => undefined)
    const lima = await step(titles.lima, () => (o.lima ?? ensureLima)(quiet), 'Install Lima yourself (brew install lima), then run this again.')
    await step(
      titles.vm,
      () => bootVm(lima, o.node, size, o, quiet),
      `\`limactl list\` shows the VM; \`cloudhatch uninstall --purge\` deletes it so serve can make a new one.`,
    )
    await step(
      titles.install,
      () => (local ? installLocal(lima, local, quiet) : installRelease(lima, o.version, quiet)),
      local ? 'Rebuild the Linux binary with `bun run dev:serve`.' : 'Check the network, then run serve again.',
    )
    let failed = 0
    if (local)
      for (const p of parts)
        await step(p.title, component(quiet, lima, p.id, true), 'It stays off until this is fixed; `bun run dev:vendors` tries again.').catch(() => failed++)
    const route = await step(titles.route, () => routeVpcs(lima, quiet))
    if (local) await step(titles.service, () => startService(lima, quiet))
    await step(
      titles.wait,
      async () => {
        const waitMs = o.waitMs ?? 300_000
        for (const stop = Date.now() + waitMs; Date.now() < stop; await sleep(o.pollMs ?? 2000)) if (await ready()) return
        const log = (await exec(inVm(lima, ['sudo', 'journalctl', '-u', 'cloudhatch', '-n', '25', '--no-pager', '-o', 'cat']))).stdout.trim()
        throw new Error(`The console didn't answer within ${Math.round(waitMs / 1000)} seconds. The service's log:\n${log}`)
      },
      `The full log: limactl shell ${VM_NAME} sudo journalctl -u cloudhatch`,
    )
    endTasks()
    // A local build isn't on the PATH, so its token is shown here; a release has `cloudhatch setup-token`.
    const token = local ? await vmSetupToken(lima, exec).catch(() => undefined) : undefined
    return { lima, token, route, failed, took: `${((Date.now() - started) / 1000).toFixed(0)}s` }
  } catch {
    endTasks()
    return undefined
  }
}

/** The card at the end of `serve`: where the console is, the token if there is one, and what to do next. */
export function serveCard({
  url,
  token,
  route,
  failed,
  took,
  local,
}: {
  url: string
  token?: string
  route: string
  failed: number
  took: string
  local: boolean
}) {
  const data = join(process.env.LIMA_HOME || join(homedir(), '.lima'), VM_NAME)
  const rows: [string, string][] = [
    ['Console', url],
    ...(token
      ? ([
          ['Setup token', token],
          ['', 'It proves you own this machine. The console asks for it once.'],
        ] as [string, string][])
      : ([['Setup token', 'run `cloudhatch setup-token` for the one you paste into the console']] as [string, string][])),
    ['Instances', route.startsWith('To reach') ? route : 'reachable from this Mac at their private addresses'],
    ['SSH', 'ssh -i <key file> <user>@<instance private IP>'],
    ['Data', `${data} (the VM's disk)`],
    ['Stop', 'Ctrl-C stops the VM too; `cloudhatch stop` does it from another terminal'],
    ...(failed
      ? ([['Components', `${failed} did not install; \`${local ? 'bun run dev:vendors' : 'cloudhatch prepare-node'}\` tries again`]] as [string, string][])
      : []),
  ]
  finalCard({
    title: 'cloudhatch is running',
    rows,
    next: local ? ['bun run dev:setup-token', 'bun run dev:vendors', 'bun run dev:stop'] : ['cloudhatch setup-token', 'cloudhatch status'],
    docs: 'https://github.com/abappi19/cloudhatch',
    took,
  })
}
