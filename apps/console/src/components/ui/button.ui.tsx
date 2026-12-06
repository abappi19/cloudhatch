import type { ComponentProps } from 'react'
import { cn } from '../../utils/cn.util'

const variants = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border border-line-strong/60 bg-surface hover:bg-subtle',
  ghost: 'hover:bg-subtle',
  danger: 'bg-danger text-on-accent hover:opacity-90',
}

const sizes = { md: 'h-8 px-3', sm: 'h-7 px-2.5 text-xs', icon: 'size-8' }

type Style = { variant?: keyof typeof variants; size?: keyof typeof sizes }

/** The button look, for links that act as buttons too. */
export const buttonClass = ({ variant = 'secondary', size = 'md' }: Style = {}, className?: string) =>
  cn(
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50',
    variants[variant],
    sizes[size],
    className,
  )

export function Button({ variant, size, className, ...props }: ComponentProps<'button'> & Style) {
  return <button type="button" className={buttonClass({ variant, size }, className)} {...props} />
}
