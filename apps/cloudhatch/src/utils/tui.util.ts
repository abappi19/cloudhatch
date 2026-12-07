import { stripVTControlCharacters, styleText } from 'node:util'

// The look of the installer's output: coloured, with a spinner on a terminal; one plain line per step when
// the output isn't a terminal, under NO_COLOR or CI, or with --plain. No dependencies.

let forcePlain = false
/** `--plain` on the command line. */
export const setPlain = (on = true) => {
  forcePlain = on
}
export const plain = () => forcePlain || !process.stdout.isTTY || 'NO_COLOR' in process.env || !!process.env.CI || process.argv.includes('--plain')

/** 0: no colour, 1: the 16 colours, 2: 256 colours, 3: truecolor (COLORTERM). */
export const colorLevel = () => {
  if (plain()) return 0
  if (/truecolor|24bit/i.test(process.env.COLORTERM ?? '')) return 3
  return /256color/.test(process.env.TERM ?? '') ? 2 : 1
}
/** `text` in the colour r, g, b: exact on truecolor, the nearest of the 256 colours on others, plain with no colour. */
export function rgb(r: number, g: number, b: number, text: string) {
  const level = colorLevel()
  if (level === 3) return `\x1b[38;2;${r};${g};${b}m${text}\x1b[39m`
  if (level === 0) return text
  const c = (v: number) => Math.round((v / 255) * 5)
  return `\x1b[38;5;${16 + 36 * c(r) + 6 * c(g) + c(b)}m${text}\x1b[39m`
}

export const paint = (format: Parameters<typeof styleText>[0], text: string) => (plain() ? text : styleText(format, text))
export const seen = (text: string) => stripVTControlCharacters(text).length // what shows, without colour codes

/** Dim text, plain where there is no colour. */
export const dim = (text: string) => paint('dim', text)
/** ✓ ok, ✗ failed, ! a warning, in colour. */
export const badge = (kind: 'ok' | 'fail' | 'warn') => (kind === 'ok' ? paint('green', '✓') : kind === 'fail' ? paint('red', '✗') : paint('yellow', '!'))
/** A link a terminal can click (OSC 8); the plain address elsewhere. */
export const link = (url: string, text = url) => (plain() ? text : `\x1b]8;;${url}\x1b\\${paint('underline', text)}\x1b]8;;\x1b\\`)

/** The task list (below) is redrawn in place; anything else printed meanwhile goes above it. */
let drawn = 0
export const emit = (line: string) => {
  const live = drawn > 0
  if (live) process.stdout.write(`\x1b[${drawn}A\x1b[J`)
  drawn = 0
  console.log(line)
  if (live) draw()
}
export const info = (text: string) => emit(dim(text))
export const warn = (text: string) => emit(`${badge('warn')} ${text}`)
/** One check result: ✓ ok, ✗ failed, ! a warning. */
export const check = (kind: 'ok' | 'fail' | 'warn', text: string) => emit(`${badge(kind)} ${text}`)
/** The one header line: what was detected. */
export const header = (text: string) => emit(paint('bold', text))

/**
 * A box with rounded corners, `title` in its top edge and `lines` inside, `width` columns wide at most
 * (`color` paints the border). A line too long for it is cut.
 */
export function card(title: string, lines: string[], { width = process.stdout.columns || 80, color = 'dim' as Parameters<typeof styleText>[0] } = {}) {
  const inner = Math.min(width - 4, Math.max(seen(title) + 2, ...lines.map(seen)))
  const cut = (l: string) => (seen(l) > inner ? `${l.slice(0, inner - 1)}…` : l)
  const edge = (text: string) => paint(color, text)
  const top = title ? ` ${title} ` : ''
  return [
    edge(`╭─${top}${'─'.repeat(inner + 1 - seen(top))}╮`),
    ...lines.map((l) => `${edge('│')} ${cut(l)}${' '.repeat(inner - seen(cut(l)))} ${edge('│')}`),
    edge(`╰${'─'.repeat(inner + 2)}╯`),
  ]
}

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
type Task = { title: string; state: 'pending' | 'running' | 'done' | 'failed' | 'skipped'; started?: number; took?: string }
let tasks: Task[] = []
let timer: ReturnType<typeof setInterval> | undefined
let frame = 0
let hooked = false
const secs = (from: number) => `${((Date.now() - from) / 1000).toFixed(1)}s`

const row = (t: Task) =>
  t.state === 'pending'
    ? dim(`○ ${t.title}`)
    : t.state === 'skipped'
      ? dim(`– ${t.title} (not needed)`)
      : t.state === 'running'
        ? `${paint('cyan', FRAMES[frame % FRAMES.length]!)} ${t.title} ${dim(secs(t.started!))}`
        : `${t.state === 'done' ? badge('ok') : badge('fail')} ${t.title} ${dim(`(${t.took})`)}`

function draw() {
  if (drawn) process.stdout.write(`\x1b[${drawn}A`)
  process.stdout.write(`${tasks.map((t) => `\r\x1b[K${row(t)}`).join('\n')}\n`)
  drawn = tasks.length
}
const showCursor = () => process.stdout.write('\x1b[?25h')
const onSigint = () => {
  showCursor()
  process.exit(130)
}
function startLive() {
  if (!hooked) {
    hooked = true
    process.stdout.write('\x1b[?25l') // hide the cursor while the list moves
    process.on('exit', showCursor)
  }
  // Ctrl-C ends the run while the list moves; endTasks gives it back, for a command that stops itself on it.
  if (!process.listeners('SIGINT').includes(onSigint)) process.on('SIGINT', onSigint)
  timer ??= setInterval(() => {
    frame++
    draw()
  }, 80)
}
const stopLive = () => {
  if (timer) clearInterval(timer)
  timer = undefined
}

/**
 * Shows every step of the run up front, pending. The `step` calls after it tick them off in place (on a terminal;
 * off one each step is a line when it ends). Call `endTasks` when the run is over.
 */
export function plan(titles: string[]) {
  tasks = titles.map((title) => ({ title, state: 'pending' as const }))
  if (!plain()) {
    startLive()
    draw()
  }
}
/** The steps that never ran show as not needed, and the cursor is back. */
export function endTasks() {
  for (const t of tasks) if (t.state === 'pending') t.state = 'skipped'
  stopLive()
  process.off('SIGINT', onSigint)
  if (drawn) draw()
  if (hooked) showCursor()
  drawn = 0
  tasks = []
}

/** Ends a run that can't start: the steps not run show as not needed, then a red box says why and `hint` what to do. The error it returns is marked shown. */
export function stop(message: string, hint: string) {
  endTasks()
  if (plain()) console.log(`${badge('fail')} ${message}\n  ${hint}`)
  else console.log(`${card('stopped', [message], { color: 'red' }).join('\n')}\n${paint('yellow', hint)}`)
  return Object.assign(new Error(message), { shown: true })
}

let count = 0
/**
 * Runs `fn` as a step: a spinner while it runs, then ✓ with the time it took, or ✗ with the end of the error
 * in a red box (and `hint`, one line on what to do) before rethrowing. Whatever `fn` prints is its own
 * business; keep long command output out of it and put it in the error, so it shows only on failure.
 */
export async function step<T>(title: string, fn: () => Promise<T> | T, hint?: string): Promise<T> {
  const live = !plain()
  const started = Date.now()
  let task = tasks.find((t) => t.title === title && t.state === 'pending')
  if (!task) tasks.push((task = { title, state: 'pending' }))
  const label = `${++count}. ${title}`
  task.state = 'running'
  task.started = started
  if (live) {
    startLive()
    draw()
  }
  try {
    const result = await fn()
    task.state = 'done'
    task.took = secs(started)
    if (live) draw()
    else console.log(`${badge('ok')} ${label} ${dim(`(${task.took})`)}`)
    return result
  } catch (error) {
    task.state = 'failed'
    task.took = secs(started)
    const message = (error as Error).message.trim()
    if (live) {
      stopLive()
      draw()
      showCursor()
      drawn = 0
      const last = message.split('\n').slice(-15)
      console.log(card('failed', last, { color: 'red' }).join('\n'))
      if (hint) console.log(paint('yellow', hint))
    } else {
      console.log(`${badge('fail')} ${label} ${dim(`(${task.took})`)}`)
      console.log(`  ${message.replaceAll('\n', '\n  ')}`)
      if (hint) console.log(`  ${paint('yellow', hint)}`)
    }
    throw error
  }
}

/** The block at the end: rows of [label, value] in a box, such as the console URL, the sign-in and the next command. */
export function summary(rows: [string, string][]) {
  if (plain()) return console.log(rows.map(([label, value]) => `${label}: ${value}`).join('\n'))
  const width = Math.max(...rows.map(([label]) => seen(label)))
  const inner = Math.max(...rows.map(([, value]) => width + 2 + seen(value)))
  console.log(`╭${'─'.repeat(inner + 2)}╮`)
  for (const [label, value] of rows) console.log(`│ ${paint('dim', label.padEnd(width))}  ${value}${' '.repeat(inner - width - 2 - seen(value))} │`)
  console.log(`╰${'─'.repeat(inner + 2)}╯`)
}
