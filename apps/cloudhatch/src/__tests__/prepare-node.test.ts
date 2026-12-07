import { stripVTControlCharacters as strip } from 'node:util'
import { expect, test, vi } from 'vitest'
import { machineFacts } from '@cloudhatch/installer/preflight'
import { prepareNode, runParts } from '../services/join.service'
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

test('a component that fails to install is reported on one line and the rest still install', async () => {
  setPlain()
  const lines: string[] = []
  vi.spyOn(console, 'log').mockImplementation((text) => void lines.push(strip(String(text))))
  const done: string[] = []
  const failed = await runParts([
    ['Incus', async () => void done.push('Incus')],
    [
      'WireGuard tools',
      async () => {
        throw new Error('no package')
      },
    ],
    ['qemu-img', async () => void done.push('qemu-img')],
  ])
  vi.restoreAllMocks()
  setPlain(false)
  expect(failed).toBe(1)
  expect(done).toEqual(['Incus', 'qemu-img'])
  expect(lines).toEqual(['✓ Incus', '✗ WireGuard tools: no package', '✓ qemu-img'])
})
