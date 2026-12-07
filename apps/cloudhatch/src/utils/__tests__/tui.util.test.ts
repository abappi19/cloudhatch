import { Writable } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, expect, test, vi } from 'vitest'
import { setPlain, step, summary } from '../tui.util'

afterEach(() => setPlain(false))

test('plain mode prints one line per step, with no colour or spinner, and the error on failure', async () => {
  setPlain()
  const lines: string[] = []
  const log = vi.spyOn(console, 'log').mockImplementation((line) => void lines.push(String(line)))
  await step('Install packages', () => 1)
  await expect(step('Start the service', () => Promise.reject(new Error('boom')), 'Run it by hand.')).rejects.toThrow('boom')
  summary([['Console', 'http://localhost:8080']])
  log.mockRestore()
  expect(lines[0]).toMatch(/^✓ 1\. Install packages \(\d+\.\ds\)$/)
  expect(lines[1]).toMatch(/^✗ 2\. Start the service/)
  expect(lines.slice(2, 4)).toEqual(['  boom', '  Run it by hand.'])
  expect(lines[4]).toBe('Console: http://localhost:8080')
  expect(lines.join('')).not.toContain('\x1b')
})

test('every line of the summary box has the same visible width, whatever the row lengths or colours', () => {
  vi.stubEnv('NO_COLOR', undefined as never)
  vi.stubEnv('CI', '')
  vi.stubGlobal(
    'process',
    Object.assign(Object.create(process), { stdout: Object.assign(new Writable({ write: (_c, _e, done) => done() }), { isTTY: true }), argv: [] }),
  )
  const lines: string[] = []
  const log = vi.spyOn(console, 'log').mockImplementation((text) => void lines.push(String(text)))
  summary([
    ['Console', 'http://localhost:8080'],
    ['Sign in', '\x1b[32madmin\x1b[39m with the password you set'],
    ['Next', 'cloudhatch join'],
  ])
  log.mockRestore()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  const box = lines.join('\n').split('\n')
  expect(box).toHaveLength(5)
  expect(new Set(box.map((l) => stripVTControlCharacters(l).length)).size).toBe(1)
})
