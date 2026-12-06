import { stripVTControlCharacters, styleText } from 'node:util'

// The look of the installer's output: coloured, with a spinner on a terminal; one plain line per step when
// the output isn't a terminal, under NO_COLOR or CI, or with --plain. No dependencies.
const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

let forcePlain = false
/** `--plain` on the command line. */
export const setPlain = (on = true) => {
  forcePlain = on
}
export const plain = () => forcePlain || !process.stdout.isTTY || 'NO_COLOR' in process.env || !!process.env.CI || process.argv.includes('--plain')

const paint = (format: Parameters<typeof styleText>[0], text: string) => (plain() ? text : styleText(format, text))

export const info = (text: string) => console.log(paint('dim', text))
export const warn = (text: string) => console.log(`${paint('yellow', '!')} ${text}`)
/** One check result: ✓ ok, ✗ failed, ! a warning. */
export const check = (kind: 'ok' | 'fail' | 'warn', text: string) =>
  console.log(`${kind === 'ok' ? paint('green', '✓') : kind === 'fail' ? paint('red', '✗') : paint('yellow', '!')} ${text}`)
/** The one header line: what was detected. */
export const header = (text: string) => console.log(paint('bold', text))

let count = 0
/**
 * Runs `fn` as a numbered step: a spinner while it runs, then ✓ with the time it took, or ✗ with the error
 * (and `hint`, one line on what to do) before rethrowing. Whatever `fn` prints is its own business; keep
 * long command output out of it and put it in the error, so it shows only on failure.
 */
export async function step<T>(title: string, fn: () => Promise<T> | T, hint?: string): Promise<T> {
  const label = `${++count}. ${title}`
  const started = Date.now()
  const took = () => `${((Date.now() - started) / 1000).toFixed(1)}s`
  let timer: ReturnType<typeof setInterval> | undefined
  if (!plain()) {
    let frame = 0
    const draw = () => process.stdout.write(`\r${paint('cyan', FRAMES[frame++ % FRAMES.length]!)} ${label}`)
    draw()
    timer = setInterval(draw, 80)
  }
  const clear = () => {
    if (timer) clearInterval(timer)
    if (!plain()) process.stdout.write('\r\x1b[K')
  }
  try {
    const result = await fn()
    clear()
    console.log(`${paint('green', '✓')} ${label} ${paint('dim', `(${took()})`)}`)
    return result
  } catch (error) {
    clear()
    console.log(`${paint('red', '✗')} ${label} ${paint('dim', `(${took()})`)}`)
    console.log(`  ${(error as Error).message.trim().replaceAll('\n', '\n  ')}`)
    if (hint) console.log(`  ${paint('yellow', hint)}`)
    throw error
  }
}

/** The block at the end: rows of [label, value] in a box, such as the console URL, the sign-in and the next command. */
export function summary(rows: [string, string][]) {
  if (plain()) return console.log(rows.map(([label, value]) => `${label}: ${value}`).join('\n'))
  const seen = (text: string) => stripVTControlCharacters(text).length // what shows, without colour codes
  const width = Math.max(...rows.map(([label]) => seen(label)))
  const inner = Math.max(...rows.map(([, value]) => width + 2 + seen(value)))
  console.log(`╭${'─'.repeat(inner + 2)}╮`)
  for (const [label, value] of rows) console.log(`│ ${paint('dim', label.padEnd(width))}  ${value}${' '.repeat(inner - width - 2 - seen(value))} │`)
  console.log(`╰${'─'.repeat(inner + 2)}╯`)
}
