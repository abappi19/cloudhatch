import { Writable } from 'node:stream'
import { stripVTControlCharacters as strip } from 'node:util'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { logo } from '../logo.util'
import { finalCard } from '../screens.util'
import { card, plan, endTasks, setPlain, step } from '../tui.util'

const terminal = (columns: number) => {
  vi.stubEnv('NO_COLOR', undefined as never)
  vi.stubEnv('CI', '')
  vi.stubEnv('COLORTERM', 'truecolor')
  vi.stubGlobal(
    'process',
    Object.assign(Object.create(process), { stdout: Object.assign(new Writable({ write: (_c, _e, done) => done() }), { isTTY: true, columns }), argv: [] }),
  )
}
let lines: string[] = []
beforeEach(() => {
  lines = []
  vi.spyOn(console, 'log').mockImplementation((text) => void lines.push(String(text)))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setPlain(false)
})

test('the logo is three lines of the same visible width that fit the terminal, with the same text in colour and plain', () => {
  for (const columns of [120, 80, 50]) {
    terminal(columns)
    const coloured = logo('v0.1.0', columns)
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    setPlain()
    const plainLines = logo('v0.1.0', columns)
    setPlain(false)
    expect(coloured).toHaveLength(3)
    expect(coloured.map(strip)).toEqual(plainLines)
    expect(new Set(plainLines.map((l) => l.length)).size).toBe(1)
    expect(plainLines[1]).toMatch(/^ ██ ▄▄▄ {4}cloudhatch {2}v0\.1\.0/)
    expect(plainLines[0]!.length).toBeLessThanOrEqual(columns)
  }
})

test('the logo is coloured in truecolor, squares teal and bars magenta, and has no escape codes in plain mode', () => {
  terminal(100)
  expect(logo('v1', 100).join('')).toContain('\x1b[38;2;55;177;191m█')
  expect(logo('v1', 100).join('')).toContain('\x1b[38;2;206;56;202m▄')
  setPlain()
  expect(logo('v1', 100).join('')).not.toContain('\x1b')
})

test('a card is as wide on every line, whatever colours and lengths its lines have', () => {
  terminal(80)
  const box = card('System', ['short', '\x1b[32mgreen and a much longer line\x1b[39m', 'x'.repeat(200)], { width: 60 })
  expect(box).toHaveLength(5)
  expect(new Set(box.map((l) => strip(l).length)).size).toBe(1)
  expect(strip(box[0]!).length).toBeLessThanOrEqual(60)
})

test('the final card in plain mode is simple lines with the time, and no escape codes', () => {
  setPlain()
  finalCard({ title: 'Ready', rows: [['Console', 'http://localhost:8080']], next: ['cloudhatch status'], docs: 'https://example.org', took: '1.0s' })
  expect(lines.join('\n')).toBe('Ready\nConsole: http://localhost:8080\nNext: cloudhatch status\nDocs: https://example.org\nDone in 1.0s')
})

test('plan and step in plain mode print one line per step, and a failure shows its error', async () => {
  setPlain()
  plan(['One', 'Two'])
  await step('One', () => 1)
  await expect(step('Two', () => Promise.reject(new Error('no luck')), 'Try again.')).rejects.toThrow('no luck')
  endTasks()
  expect(lines.map((l) => l.replace(/\(\d+\.\ds\)/, '(t)'))).toEqual(['✓ 1. One (t)', '✗ 2. Two (t)', '  no luck', '  Try again.'])
})
