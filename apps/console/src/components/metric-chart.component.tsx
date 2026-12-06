import { useState } from 'react'
import type { Series } from '../types/resource.type'

const W = 320
const H = 96

/**
 * One metric over the last hour as a line, its name as the title. Hovering shows the value and time under
 * the pointer; the table view is the latest value under the title.
 */
export function MetricChart({ series }: { series: Series }) {
  const [hover, setHover] = useState<number | null>(null)
  const values = series.points.map(([, v]) => v)
  const max = Math.max(1, ...values) * 1.1
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * W
  const y = (v: number) => H - (v / max) * H
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const shown = hover ?? values.length - 1
  const fmt = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)} ${series.unit}`
  return (
    <figure className="rounded-md border border-line bg-surface p-3">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{series.name}</span>
        <span className="text-muted">
          {values[shown] !== undefined ? fmt(values[shown]) : '–'}
          {hover !== null && `, ${new Date(series.points[hover]![0]).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-2 h-24 w-full overflow-visible"
        role="img"
        aria-label={`${series.name}, last hour, latest ${values.length ? fmt(values.at(-1)!) : 'none'}`}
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
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>1 hour ago</span>
        <span>now</span>
      </div>
    </figure>
  )
}
