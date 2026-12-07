import { cpus } from 'node:os'
import type { Check, MachineFacts } from '@cloudhatch/installer/preflight'
import { storageDriver } from '@cloudhatch/installer/preflight'
import { logo } from './logo.util'
import { badge, card, check, dim, emit, link, paint, plain, seen } from './tui.util'

const cols = () => Math.min(process.stdout.columns || 80, 100)

/** The logo, then a blank line. Nothing in plain mode, which keeps its output to the facts. */
export function banner(version: string) {
  if (plain()) return
  emit(`\n${logo(version).join('\n')}\n`)
}

/** `label  value` rows in two columns of `width` each, side by side, or one below the other when it is narrow. */
function columns(left: string[], right: string[], width: number) {
  const half = Math.max(...left.map(seen)) + 3
  if (half + Math.max(...right.map(seen)) > width - 4) return [...left, ...right]
  return Array.from({ length: Math.max(left.length, right.length) }, (_, i) => {
    const l = left[i] ?? ''
    return l + ' '.repeat(half - seen(l)) + (right[i] ?? '')
  })
}

const fact = (kind: 'ok' | 'fail' | 'warn', label: string, value: string) => `${badge(kind)} ${dim(label.padEnd(8))}${value}`

/**
 * The System card: what this machine has and whether it is enough, a badge on each fact. A required check that failed is
 * explained under the card. On a plain output it is the checks, one line each.
 */
export function systemCard(facts: MachineFacts, checks: Check[]) {
  if (plain()) {
    for (const c of checks) check(c.ok ? 'ok' : c.required ? 'fail' : 'warn', `${c.name}: ${c.detail}`)
    return
  }
  const by = (name: string) => checks.find((c) => c.name === name)!
  const kind = (name: string) => (by(name).ok ? 'ok' : by(name).required ? 'fail' : 'warn')
  const width = cols()
  const model =
    cpus()[0]
      ?.model.replace(/\s+/g, ' ')
      .replace(/\(R\)|\(TM\)| CPU| Processor/g, '')
      .trim() ?? 'unknown'
  const left = [
    fact(kind('distro'), 'OS', `${facts.os.id} ${facts.os.versionId} ${facts.arch}`),
    fact('ok', 'CPU', `${model.slice(0, 20)}, ${cpus().length} cores`),
    fact(kind('memory'), 'RAM', `${facts.memoryGb} GB`),
    fact(kind('disk'), 'Disk', `${facts.freeDiskGb} GB free`),
  ]
  const right = [
    fact(kind('kvm'), 'KVM', facts.kvm ? 'VMs and containers' : 'containers only'),
    fact('ok', 'Storage', storageDriver(facts)),
    fact(kind('root'), 'Root', facts.root ? 'yes' : 'no, use sudo'),
    fact(kind('cgroup2'), 'cgroups', facts.cgroup2 ? 'v2' : 'not v2'),
  ]
  const lines = [...columns(left, right, width), '', fact(kind('distro'), 'Path', by('distro').detail)]
  emit(card('System', lines, { width }).join('\n'))
  for (const c of checks) if (!c.ok && c.required) check('fail', `${c.name}: ${c.detail}`)
}

/** The card at the end of a run: a success banner, the console as a link, the rows, the next commands, the docs and the time. */
export function finalCard({ title, rows, next, docs, took }: { title: string; rows: [string, string][]; next: string[]; docs: string; took: string }) {
  if (plain()) {
    emit([title, ...rows.map(([l, v]) => (l ? `${l}: ${v}` : `  ${v}`)), ...next.map((n) => `Next: ${n}`), `Docs: ${docs}`, `Done in ${took}`].join('\n'))
    return
  }
  const width = Math.max(...rows.map(([l]) => l.length))
  const lines = [
    `${badge('ok')} ${paint('bold', title)}`,
    '',
    ...rows.map(([l, v]) => `${dim(l.padEnd(width))}  ${/^https?:/.test(v) ? link(v) : v}`),
    '',
    dim('Next steps'),
    ...next.map((n) => `  ${paint('cyan', '$')} ${n}`),
    '',
    `${dim('Docs'.padEnd(width))}  ${link(docs)}`,
    dim(`Done in ${took}`),
  ]
  emit(card('', lines, { width: cols(), color: 'green' }).join('\n'))
}
