import { expect, test } from 'vitest'
import { evaluate } from '../evaluate.util'

const rule = { metric: 'cpu' as const, comparison: '>' as const, threshold: 80, evaluationPeriods: 3 }

test.each([
  { values: [], state: 'INSUFFICIENT_DATA' },
  { values: [90, 95], state: 'INSUFFICIENT_DATA' },
  { values: [90, 95, 99], state: 'ALARM' },
  { values: [10, 90, 95, 99], state: 'ALARM' }, // only the last 3 count
  { values: [90, 70, 99], state: 'OK' },
  { values: [80, 80, 80], state: 'OK' }, // > is strict
])('$values is $state', ({ values, state }) => {
  expect(evaluate(values, rule).state).toBe(state)
})

test('each comparison', () => {
  expect(evaluate([80], { ...rule, evaluationPeriods: 1, comparison: '>=' }).state).toBe('ALARM')
  expect(evaluate([79], { ...rule, evaluationPeriods: 1, comparison: '<' }).state).toBe('ALARM')
  expect(evaluate([80], { ...rule, evaluationPeriods: 1, comparison: '<=' }).state).toBe('ALARM')
  expect(evaluate([81], { ...rule, evaluationPeriods: 1, comparison: '<=' }).state).toBe('OK')
})

test('says why', () => {
  expect(evaluate([90, 95, 99], rule).reason).toBe('cpu > 80 for 3 periods (latest 99)')
  expect(evaluate([90], rule).reason).toBe('1 of the last 3 periods have data')
})
