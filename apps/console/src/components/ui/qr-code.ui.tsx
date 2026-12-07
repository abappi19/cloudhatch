import { encode } from 'uqr'

/** A QR code drawn as SVG squares, dark on white in both themes so phones can scan it. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { data, size } = encode(value, { border: 2 })
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="size-48 rounded bg-white p-1" shapeRendering="crispEdges">
      {data.flatMap((row, y) => row.map((on, x) => on && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#000" />))}
    </svg>
  )
}
