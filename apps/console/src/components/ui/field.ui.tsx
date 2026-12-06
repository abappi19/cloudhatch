import { type ComponentProps, type ReactNode, useId } from 'react'
import { cn } from '../../utils/cn.util'

export const inputClass =
  'h-8 w-full rounded border border-line-strong/60 bg-surface px-2.5 text-fg placeholder:text-muted aria-invalid:border-danger disabled:opacity-60'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(inputClass, 'pr-7', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(inputClass, 'h-auto min-h-24 py-2 font-mono text-xs', className)} {...props} />
}

/**
 * A label, its control, a hint and the error, linked for screen readers. `children` gets the control's
 * id and its aria attributes.
 */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: ReactNode
  error?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string }) => ReactNode
}) {
  const id = useId()
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': `${id}-help` })}
      <p id={`${id}-help`} className={cn('text-xs', error ? 'text-danger' : 'text-muted')}>
        {error ?? hint}
      </p>
    </div>
  )
}
