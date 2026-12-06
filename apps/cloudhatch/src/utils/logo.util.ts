import { colorLevel, dim, paint, rgb, seen } from './tui.util'

// The mark, three rows: a thick slash, and to its right three bars (small, medium, long) whose left edges follow the
// slash's diagonal, so they step outward as they go down. Block characters only; the slash is the first `██` of a row.
const MARK = ['   ██ ▄', '  ██ ▄▄▄', ' ██ ▄▄▄▄▄']

const FROM: [number, number, number] = [34, 211, 238] // cyan
const TO: [number, number, number] = [167, 139, 250] // violet
const mix = (t: number) => FROM.map((a, i) => Math.round(a + (TO[i]! - a) * t)) as [number, number, number]
const WIDTH = Math.max(...MARK.map((l) => l.length))

/** A mark row shaded from cyan to violet across its width, the slash bold; plain where there is no colour. */
function shade(row: string) {
  if (!colorLevel()) return row.padEnd(WIDTH)
  const slash = row.indexOf('██')
  return [...row.padEnd(WIDTH)]
    .map((ch, i) => (ch === ' ' ? ch : (i === slash ? '\x1b[1m' : '') + rgb(...mix(i / (WIDTH - 1)), ch) + (i === slash ? '\x1b[22m' : '')))
    .join('')
}

/** The logo as three lines of the same visible width: the mark, with `cloudhatch`, the version and a tagline beside it. */
export function logo(version: string, columns = process.stdout.columns || 80) {
  const side = ['', `${paint('bold', 'cloudhatch')}  ${dim(version)}`, columns >= 60 ? dim('self-hosted cloud') : '']
  const lines = MARK.map((row, i) => `${shade(row)}   ${side[i]}`)
  const width = Math.max(...lines.map(seen))
  return lines.map((l) => l + ' '.repeat(width - seen(l)))
}
