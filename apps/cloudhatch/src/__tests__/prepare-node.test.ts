import { stripVTControlCharacters as strip } from 'node:util'
import { expect, test, vi } from 'vitest'
import { machineFacts } from '@cloudhatch/installer/preflight'
import { prepareNode } from '../services/join.service'
import { plan, setPlain } from '../utils/tui.util'

// A failed required check stops the run before any step starts, and says so in a red box with what to do.
test('a failed required check stops prepareNode before any step, with the reason and the hint', async () => {
  setPlain()
  const lines: string[] = []
  vi.spyOn(console, 'log').mockImplementation((text) => void lines.push(strip(String(text))))
  plan(['Install Incus', 'Install WireGuard tools'])
  const error = await prepareNode(false, { ...machineFacts(), root: false }).catch((e: Error) => e)
  vi.restoreAllMocks()
  setPlain(false)
  expect(error).toMatchObject({ message: 'This machine can’t be a node yet.', shown: true })
  const out = lines.join('\n')
  expect(out).toContain('✗ root: run it with sudo')
  expect(out).toContain('Fix the checks marked ✗ above, then run this again.')
  expect(out).not.toMatch(/✓ \d+\. Install/)
})
