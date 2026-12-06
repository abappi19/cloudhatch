export type Policy = {
  /** Instances in service, the ones the metric is measured on. */
  current: number
  desired: number
  min: number
  max: number
  /** Their average metric; undefined when nothing was measured. */
  metric: number | undefined
  target: number
  /** Milliseconds since the group last scaled; Infinity when it never has. */
  sinceScaled: number
  scaleOutCooldownMs: number
  scaleInCooldownMs: number
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * The target-tracking policy: the capacity that brings the metric to the target,
 * `ceil(current × metric / target)`, clamped to min and max. Out goes straight there once the scale-out
 * cooldown has passed; in goes one instance at a time, after the longer scale-in cooldown.
 */
export function decide(p: Policy) {
  const desired = clamp(p.desired, p.min, p.max)
  if (p.metric === undefined || p.current === 0) return desired
  const want = clamp(Math.ceil((p.current * p.metric) / p.target), p.min, p.max)
  if (want > desired && p.sinceScaled >= p.scaleOutCooldownMs) return want
  if (want < desired && p.sinceScaled >= p.scaleInCooldownMs) return desired - 1
  return desired
}
