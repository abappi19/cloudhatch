import { relativeTime } from './time.util'

/** 1536 → "1.5 KB": bytes in powers of 1024. */
export function bytes(n: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let i = 0
  for (; n >= 1024 && i < units.length - 1; i++) n /= 1024
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}

/** How a field's value reads in a table cell or a detail page, by its name's ending. */
export function formatField(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '–'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number' && key.endsWith('Bytes')) return bytes(value)
  if (typeof value === 'number' && key.endsWith('Gb')) return `${value} GB`
  if (typeof value === 'number' && key.endsWith('Gib')) return `${value} GiB`
  if (typeof value === 'number' && key.endsWith('Mb')) return value >= 1024 ? `${value / 1024} GB` : `${value} MB`
  if (Array.isArray(value)) return value.some((v) => typeof v === 'object') ? `${value.length}` : value.join(', ')
  if (value instanceof Date) return relativeTime(value)
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)) return relativeTime(value)
  if (typeof value === 'number') return value.toLocaleString()
  return String(value)
}
