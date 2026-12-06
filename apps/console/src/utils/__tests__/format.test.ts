import { expect, test } from 'vitest'
import { bytes, formatField } from '../format.util'
import { relativeTime } from '../time.util'

test('sizes, flags and lists read as words', () => {
  expect(bytes(512)).toBe('512 B')
  expect(bytes(1536)).toBe('1.5 KB')
  expect(bytes(64_424_509_440)).toBe('60 GB')
  expect(formatField('sizeGb', 20)).toBe('20 GB')
  expect(formatField('memoryMb', 2048)).toBe('2 GB')
  expect(formatField('versioning', false)).toBe('No')
  expect(formatField('anything', null)).toBe('–')
  expect(formatField('groups', ['a', 'b'])).toBe('a, b')
})

test('relative times', () => {
  const now = Date.parse('2026-12-06T12:00:00Z')
  expect(relativeTime('2026-12-06T11:59:30Z', now)).toBe('just now')
  expect(relativeTime('2026-12-06T11:57:00Z', now)).toBe('3 minutes ago')
  expect(relativeTime('2026-12-05T12:00:00Z', now)).toBe('yesterday')
})
