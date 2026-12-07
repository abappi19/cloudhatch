import { colorLevel, dim, paint, rgb, seen } from './tui.util'

// The mark, three rows like assets/logo.svg: three squares (teal) stepping down and left, and to their right three bars
// (magenta, half a square tall, 1, 3 and 5 wide). Block characters only: `█` is a square's width of two, `▄` a bar.
const MARK = ['  ██ ▄', ' ██ ▄▄▄', '██ ▄▄▄▄▄']
const TEAL: [number, number, number] = [0x37, 0xb1, 0xbf]
const MAGENTA: [number, number, number] = [0xce, 0x38, 0xca]
const WIDTH = Math.max(...MARK.map((l) => l.length))

/** A mark row with the squares teal and the bars magenta; plain where there is no colour. */
function shade(row: string) {
  if (!colorLevel()) return row.padEnd(WIDTH)
  return [...row.padEnd(WIDTH)].map((ch) => (ch === ' ' ? ch : rgb(...(ch === '█' ? TEAL : MAGENTA), ch))).join('')
}

/** The logo as three lines of the same visible width: the mark, with `cloudhatch`, the version and a tagline beside it. */
export function logo(version: string, columns = process.stdout.columns || 80) {
  const side = ['', `${paint('bold', 'cloudhatch')}  ${dim(version)}`, columns >= 60 ? dim('self-hosted cloud') : '']
  const lines = MARK.map((row, i) => `${shade(row)}   ${side[i]}`)
  const width = Math.max(...lines.map(seen))
  return lines.map((l) => l + ' '.repeat(width - seen(l)))
}
