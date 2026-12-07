import { expect, test } from 'vitest'
import { startOptional } from '../optional.util'

test('an optional service that fails to start is a warning, and serve goes on', async () => {
  const said: string[] = []
  expect(
    await startOptional(
      'DNS (PowerDNS)',
      async () => {},
      (text) => said.push(text),
    ),
  ).toBe(true)
  expect(
    await startOptional(
      'DNS (PowerDNS)',
      async () => {
        throw new Error('`systemctl restart pdns` failed with exit code 1.')
      },
      (text) => said.push(text),
    ),
  ).toBe(false)
  expect(said).toEqual([
    "DNS (PowerDNS) didn't start, so it is off until that is fixed (cloudhatch status shows it): `systemctl restart pdns` failed with exit code 1.",
  ])
})
