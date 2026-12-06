import { colorLevel, dim, paint, rgb } from './tui.util'

// The mark on one line: a bold slash, then three marks stepping down like a stack, small and high to large and low
// (the "/:" idea). Plain characters, so the line looks the same in any terminal.
const MARK = ['/', '˙', '▪', '▄'] as const

const FROM: [number, number, number] = [34, 211, 238] // cyan
const TO: [number, number, number] = [167, 139, 250] // violet
const mix = (t: number) => FROM.map((a, i) => Math.round(a + (TO[i]! - a) * t)) as [number, number, number]

/** The mark shaded from cyan to violet, its slash bold; plain where there is no colour. */
export const mark = () =>
  MARK.map((ch, i) => (colorLevel() ? (i === 0 ? '\x1b[1m' : '') + rgb(...mix(i / (MARK.length - 1)), ch) + (i === 0 ? '\x1b[22m' : '') : ch)).join('')

/** The logo as one line: the mark, `cloudhatch`, the version, and below it a tagline when there is room for it. */
export function logo(version: string, columns = process.stdout.columns || 80) {
  const tagline = columns >= 60 ? `  ${dim('self-hosted cloud')}` : ''
  return [`${mark()}  ${paint('bold', 'cloudhatch')}  ${dim(version)}${tagline}`]
}
