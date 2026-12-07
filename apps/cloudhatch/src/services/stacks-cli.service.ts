import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { parseArgs } from 'node:util'

const HELP = `Usage:
  cloudhatch plan -f <stack.yaml> [--stack <name>] [--param <key>=<value>]…
  cloudhatch apply -f <stack.yaml> [--stack <name>] [--param <key>=<value>]… [--yes]
  cloudhatch stacks list
  cloudhatch stacks delete <name> [--yes]

The stack's name is the file's name unless --stack gives one. Set CLOUDHATCH_URL (default
http://localhost:8080), CLOUDHATCH_TOKEN (an API token) and CLOUDHATCH_PROJECT (or --project).
`

type Change = { name: string; type: string; action: string; changed?: string[]; deleteFirst?: string }
type StackView = { name: string; status: string; statusReason: string | null; outputs: Record<string, unknown>; updatedAt: string | null }

const SIGN: Record<string, string> = { create: '+', update: '~', replace: '-/+', delete: '-' }

/** The change set as lines, without the resources that don't change. */
export function formatChanges(changes: Change[]) {
  const lines = changes
    .filter((c) => c.action !== 'no-op')
    .map(
      (c) => `${SIGN[c.action]} ${c.action} ${c.name} (${c.type})${c.changed ? `: ${c.changed.join(', ')}` : ''}${c.deleteFirst ? ` (${c.deleteFirst})` : ''}`,
    )
  return lines.length ? lines : ['No changes.']
}

/** `cloudhatch plan`, `apply` and `stacks`: the stacks API from the command line. Returns the exit code. */
export async function runStacksCli(argv: string[], { prompt = ask, out = console.log } = {}) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      file: { type: 'string', short: 'f' },
      stack: { type: 'string' },
      project: { type: 'string' },
      param: { type: 'string', multiple: true },
      yes: { type: 'boolean', short: 'y' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  const [command, sub, target] = positionals
  const project = values.project ?? process.env.CLOUDHATCH_PROJECT
  if (values.help || !project) {
    out(project ? HELP : `${HELP}\nSay which project: --project <id> or CLOUDHATCH_PROJECT.`)
    return values.help ? 0 : 1
  }
  const base = `${process.env.CLOUDHATCH_URL ?? 'http://localhost:8080'}/v1/projects/${project}/stacks`
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${process.env.CLOUDHATCH_TOKEN ?? ''}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const answer = res.status === 204 ? undefined : await res.json().catch(() => undefined)
    if (!res.ok) {
      const { message, problems } = (answer ?? {}) as { message?: string; problems?: string[] }
      throw new Error([message ?? `The API answered ${res.status}.`, ...(problems ?? []).map((p) => `  ${p}`)].join('\n'))
    }
    return answer
  }

  if (command === 'stacks' && sub === 'list') {
    const stacks = (await api('GET', '')) as StackView[]
    out(stacks.length ? stacks.map((s) => `${s.name}\t${s.status}${s.statusReason ? `\t${s.statusReason}` : ''}`).join('\n') : 'No stacks.')
    return 0
  }
  if (command === 'stacks' && sub === 'delete' && target) {
    if (!values.yes && !(await prompt(`Delete stack ${target} and every resource it made? [y/N] `))) return 1
    await api('DELETE', `/${target}`)
    return report(await waitFor(api, target, out), out)
  }
  if ((command === 'plan' || command === 'apply') && values.file) {
    const name = values.stack ?? basename(values.file, extname(values.file))
    const parameters = Object.fromEntries((values.param ?? []).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
    const body = { template: readFileSync(values.file, 'utf8'), parameters }
    const { changes } = (await api('POST', `/${name}/plan`, body)) as { changes: Change[] }
    out(formatChanges(changes).join('\n'))
    if (command === 'plan') return 0
    if (!values.yes && !(await prompt(`Apply these changes to stack ${name}? [y/N] `))) return 1
    await api('PUT', `/${name}`, body)
    return report(await waitFor(api, name, out), out)
  }
  out(HELP)
  return 1
}

/** Polls the stack until its apply or delete ends. Undefined once it's deleted. */
async function waitFor(api: (method: string, path: string) => Promise<unknown>, name: string, out: (line: string) => void) {
  for (let last = ''; ; await Bun.sleep(2000)) {
    const stack = (await api('GET', `/${name}`).catch((error: Error) => (error.message === 'Stack not found.' ? undefined : Promise.reject(error)))) as
      | StackView
      | undefined
    if (!stack) return undefined
    if (stack.status !== last) out(`${name}: ${(last = stack.status)}`)
    if (!['applying', 'rolling-back', 'deleting'].includes(stack.status)) return stack
  }
}

function report(stack: StackView | undefined, out: (line: string) => void) {
  if (!stack) return 0
  if (stack.statusReason) out(stack.statusReason)
  for (const [key, value] of Object.entries(stack.outputs)) out(`${key} = ${typeof value === 'string' ? value : JSON.stringify(value)}`)
  return stack.status === 'applied' ? 0 : 1
}

async function ask(question: string) {
  process.stdout.write(question)
  for await (const line of console) return /^y(es)?$/i.test(line.trim())
  return false
}
