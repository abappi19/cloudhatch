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
