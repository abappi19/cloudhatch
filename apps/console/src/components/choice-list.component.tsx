import type { ReactNode } from 'react'
import { cn } from '../utils/cn.util'

/** Radio buttons drawn as rows, for picking one of a few resources (an image, a size). */
export function ChoiceList<T extends string>({
  name,
  label,
  value,
  onChange,
  options,
  error,
}: {
  name: string
  label: string
  value: T
  onChange: (value: T) => void
  options: { value: T; title: ReactNode; detail?: ReactNode }[]
  error?: string
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 font-medium">{label}</legend>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded border px-3 py-2',
            o.value === value ? 'border-accent bg-accent/8' : 'border-line hover:bg-subtle',
          )}
        >
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span className="font-medium">{o.title}</span>
          {o.detail && <span className="ml-auto text-right text-muted">{o.detail}</span>}
        </label>
      ))}
      {error && <p className="text-xs text-danger">{error}</p>}
    </fieldset>
  )
}
