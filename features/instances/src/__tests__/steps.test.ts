import { expect, test } from 'vitest'
import { incus } from '@cloudhatch/incus'
import type { Job } from '@cloudhatch/jobs'
import { ended, settled } from '../services/jobs/steps.service'

// Real Incus forgets an ended operation 5 s later and answers 404 "Operation not found"; the fake never does.
const forgetful = incus({
  transport: async (_method, path) =>
    path.startsWith('/1.0/operations/')
      ? { status: 404, body: { type: 'error', error: 'Operation not found', error_code: 404 } }
      : { status: 200, body: { type: 'sync', metadata: { name: 'i-1', status: 'Stopped' } } },
})
const job = { state: { operation: 'op-1' } } as unknown as Job

test('an operation Incus has forgotten counts as ended, and the instance state says how it went', async () => {
  expect(await settled(forgetful, job)).toBe(true)
  await expect(ended(forgetful, 'i-1', 'Running')).rejects.toThrow('the instance is Stopped, not Running')
  await ended(forgetful, 'i-1', 'Stopped')
})
