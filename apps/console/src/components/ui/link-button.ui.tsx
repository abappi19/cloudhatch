import type { ComponentProps } from 'react'
import { cn } from '../../utils/cn.util'

/** A button that looks like a link, for "Create new ..." beside a picker. It opens a dialog and leaves the page where it is. */
export function LinkButton({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" className={cn('cursor-pointer text-accent hover:underline', className)} {...props} />
}
