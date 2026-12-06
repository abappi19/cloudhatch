import { colorLevel, dim, rgb } from './tui.util'

// The mark: a slash with two stacked dots to its right, the small one near the slash's top and the big one beside
// its foot, both on the slash's slant, like layers. Plain characters, so every line has the same width.
const MARKS = {
  // A: a thin slash and round dots.
  a: ['     ╱ ▪', '    ╱', '   ╱', '  ╱  ▄██▄', ' ╱   ▀██▀'],
  // B: a chunky slash of quadrant blocks.
  b: ['    ▞▞  ▪', '   ▞▞', '  ▞▞', ' ▞▞  ▄██▄', '▞▞   ▀██▀'],
  // C: three rows, for tight spaces.
  c: ['  ╱ ▪', ' ╱', '╱ ▄█▄'],
} as const
export type LogoVariant = keyof typeof MARKS

const FROM: [number, number, number] = [34, 211, 238] // cyan
const TO: [number, number, number] = [167, 139, 250] // violet
const mix = (t: number) => FROM.map((a, i) => Math.round(a + (TO[i]! - a) * t)) as [number, number, number]

/** `line` with its characters shaded from cyan to violet across `width` columns; plain where there is no colour. */
export function gradient(line: string, width: number) {
  if (!colorLevel()) return line
  return [...line].map((ch, i) => (ch === ' ' ? ch : rgb(...mix(i / Math.max(1, width - 1)), ch))).join('')
}

const pad = (lines: string[]) => {
  const width = Math.max(...lines.map((l) => l.length))
  return lines.map((l) => l.padEnd(width))
}

/**
 * The logo as lines, all the same visible width: the mark with `cloudhatch`, a tagline and the version beside it
 * (variant `a` or `b`), or smaller (`c`, and below 60 columns).
 */
export function logo(version: string, variant: LogoVariant = 'a', columns = process.stdout.columns || 80) {
  const small = columns < 60 || variant === 'c'
  const mark = pad([...MARKS[small ? 'c' : variant]])
  const markWidth = mark[0]!.length
  const word = small ? 'cloudhatch' : 'c l o u d h a t c h'
  const side: ([string, string] | undefined)[] = small
    ? [undefined, ['word', word], ['dim', `self-hosted cloud ${version}`]]
    : [undefined, ['word', word], ['dim', 'self-hosted cloud'], ['dim', version], undefined]
  const rows = mark.map((m, i) => ({ m, s: side[i] }))
  const width = Math.max(...rows.map(({ s }) => markWidth + 3 + (s?.[1].length ?? 0)))
  return rows.map(({ m, s }) => {
    const text = s ? (s[0] === 'word' ? gradient(s[1], s[1].length) : dim(s[1])) : ''
    const used = markWidth + 3 + (s?.[1].length ?? 0)
    return gradient(m, markWidth) + '   ' + text + ' '.repeat(width - used)
  })
}
