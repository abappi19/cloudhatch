import { CATEGORY_TONE, type Service } from '../../consts/services.const'
import { cn } from '../../utils/cn.util'

/** A service's square: its category's colour and the first letters of its name. */
export function ServiceTile({ service, className }: { service: Service; className?: string }) {
  const letters = service.name
    .split(/[\s-]+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
  return (
    <span
      aria-hidden
      className={cn('grid size-7 shrink-0 place-items-center rounded text-[11px] font-semibold text-white', CATEGORY_TONE[service.category], className)}
    >
      {letters.length > 1 ? letters : service.name.slice(0, 2)}
    </span>
  )
}
