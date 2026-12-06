import { useState } from 'react'
import { bytes } from '../utils/format.util'

const W = 320
const H = 96

/** A value in the API's unit: percent, bytes or bytes/s. */
export function formatMetric(value: number, unit: string) {
  if (unit === 'percent') return `${value.toFixed(value < 10 ? 1 : 0)}%`
  if (unit === 'bytes') return bytes(value)
  if (unit === 'bytes/s') return `${bytes(value)}/s`
  return `${value.toFixed(1)} ${unit}`
}

/**
 * One metric over the last hour as a line, its name as the title. Hovering shows the value and time under
 * the pointer; otherwise the title shows the latest value.
 */
export function MetricChart({ name, unit, points, error }: { name: string; unit: string; points?: { time: Date | string; value: number }[]; error?: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const values = points?.map((p) => p.value) ?? []
  const max = Math.max(1, ...values) * 1.1
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W
  const y = (v: number) => H - (v / max) * H
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const shown = hover ?? values.length - 1
  const latest = values.length ? formatMetric(values.at(-1)!, unit) : 'no data'
  return (
    <figure className="rounded-md border border-line bg-surface p-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{name}</span>
        <span className="text-muted">
          {values[shown] !== undefined ? formatMetric(values[shown], unit) : '–'}
          {hover !== null && `, ${new Date(points![hover]!.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
        </span>
      </figcaption>
      {error ? (
        <p className="grid h-24 place-items-center text-danger">{error}</p>
      ) : !points ? (
        <p className="grid h-24 place-items-center text-muted">Loading…</p>
      ) : !values.length ? (
        <p className="grid h-24 place-items-center text-muted">No data in the last hour.</p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="mt-2 h-24 w-full overflow-visible"
          role="img"
          aria-label={`${name}, last hour, latest ${latest}`}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setHover(Math.round(((e.clientX - box.left) / box.width) * (values.length - 1)))
          }}
          onMouseLeave={() => setHover(null)}
        >
          <line x1="0" x2={W} y1={H} y2={H} className="stroke-line" vectorEffect="non-scaling-stroke" />
          <path d={line} fill="none" className="stroke-accent" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} className="stroke-line-strong" vectorEffect="non-scaling-stroke" />}
        </svg>
      )}
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>1 hour ago</span>
        <span>now</span>
      </div>
    </figure>
  )
}
