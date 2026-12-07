import { cn } from '../../utils/cn.util'

/** A row of tabs. The caller keeps which one is open, so it can live in the URL. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (tab: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line pb-px">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={tab === value}
          onClick={() => onChange(tab)}
          className={cn(
            '-mb-px cursor-pointer border-b-2 px-3 py-2 font-medium whitespace-nowrap',
            tab === value ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg',
          )}
        >
          {tab}
        </button>
      ))}
    </div>
  )
}
