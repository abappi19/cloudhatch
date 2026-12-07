import { type ComponentProps, useRef } from 'react'
import { Select } from './field.ui'

const CREATE = '__create__'

/**
 * A select whose list ends with a separated "+ Create new …" item, as in the AWS console. Choosing it calls
 * `onCreate` and leaves the selection as it was; the screen selects the new resource when it exists. The item
 * shows when the list is empty too.
 */
export function CreatableSelect({
  createLabel,
  onCreate,
  children,
  onChange,
  onMouseDown,
  onKeyDown,
  ...props
}: ComponentProps<typeof Select> & { createLabel: string; onCreate: () => void }) {
  const before = useRef('') // the value when the list was opened, to put back
  return (
    <Select
      {...props}
      onMouseDown={(e) => {
        before.current = e.currentTarget.value
        onMouseDown?.(e)
      }}
      onKeyDown={(e) => {
        before.current = e.currentTarget.value
        onKeyDown?.(e)
      }}
      onChange={(e) => {
        if (e.target.value !== CREATE) return onChange?.(e)
        e.target.value = before.current
        onCreate()
      }}
    >
      {children}
      <option disabled>──────────</option>
      <option value={CREATE} className="font-semibold text-accent">
        + {createLabel}
      </option>
    </Select>
  )
}
