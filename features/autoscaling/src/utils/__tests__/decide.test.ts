import { expect, test } from 'vitest'
import { decide } from '../decide.util'

const base = {
  metric: undefined as number | undefined,
  current: 2,
  desired: 2,
  min: 1,
  max: 10,
  target: 50,
  sinceScaled: Infinity,
  scaleOutCooldownMs: 60_000,
  scaleInCooldownMs: 300_000,
}

test.each([
  { name: 'on target stays', p: { metric: 50 }, desired: 2 },
  { name: 'out goes straight to ceil(current × metric / target)', p: { metric: 90 }, desired: 4 },
  { name: 'out rounds up', p: { metric: 51 }, desired: 3 },
  { name: 'out is clamped to max', p: { metric: 400 }, desired: 10 },
  { name: 'out waits for its cooldown', p: { metric: 90, sinceScaled: 30_000 }, desired: 2 },
  { name: 'in goes one at a time', p: { current: 6, desired: 6, metric: 5 }, desired: 5 },
  { name: 'in waits for its longer cooldown', p: { current: 6, desired: 6, metric: 5, sinceScaled: 120_000 }, desired: 6 },
  { name: 'in never goes below min', p: { current: 1, desired: 1, metric: 1 }, desired: 1 },
  { name: 'no metric keeps desired', p: { metric: undefined }, desired: 2 },
  { name: 'nothing in service keeps desired', p: { current: 0, metric: 90 }, desired: 2 },
  { name: 'a desired outside min and max is pulled in', p: { desired: 20, metric: undefined }, desired: 10 },
  { name: 'measured on the in-service instances while others launch', p: { current: 2, desired: 4, metric: 90 }, desired: 4 },
])('$name', ({ p, desired }) => {
  expect(decide({ ...base, ...p })).toBe(desired)
})
