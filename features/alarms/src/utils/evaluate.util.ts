import type { Alarm } from '../db/alarms.schema'

type Rule = Pick<Alarm, 'metric' | 'comparison' | 'threshold' | 'evaluationPeriods'>

const breaches = (value: number, { comparison, threshold }: Rule) =>
  comparison === '>' ? value > threshold : comparison === '>=' ? value >= threshold : comparison === '<' ? value < threshold : value <= threshold

/** The alarm's state from its metric's values, one per period, oldest first, and why. */
export function evaluate(values: number[], rule: Rule): { state: Alarm['state']; reason: string } {
  const n = rule.evaluationPeriods
  const last = values.slice(-n)
  if (last.length < n) return { state: 'INSUFFICIENT_DATA', reason: `${last.length} of the last ${n} periods have data` }
  const latest = last.at(-1)!
  if (last.every((v) => breaches(v, rule)))
    return { state: 'ALARM', reason: `${rule.metric} ${rule.comparison} ${rule.threshold} for ${n} period${n > 1 ? 's' : ''} (latest ${latest})` }
  return { state: 'OK', reason: `${rule.metric} was ${latest}, threshold ${rule.comparison} ${rule.threshold}` }
}
