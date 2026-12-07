import { Link } from 'wouter'
import { CATEGORIES, SERVICES } from '../../consts/services.const'
import { Icon } from '../ui/icon.ui'
import { Menu } from '../ui/menu.ui'
import { ServiceTile } from './service-tile.component'
import { PreviewBadge } from '../ui/preview-badge.ui'

/** Every service, grouped by category, under the top bar's Services button. */
export function ServicesMenu() {
  return (
    <Menu
      label="Services"
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded px-2 text-bar-fg hover:bg-white/10"
      panelClassName="fixed inset-x-2 top-12 mt-0 max-h-[80vh] overflow-y-auto p-4 md:inset-x-4"
      trigger={
        <>
          <Icon name="grid" />
          <span className="hidden sm:inline">Services</span>
        </>
      }
    >
      {(close) => (
        <nav aria-label="Services" className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((category) => (
            <section key={category}>
              <h2 className="mb-1 px-2 text-xs font-semibold text-muted">{category}</h2>
              <ul>
                {SERVICES.filter((s) => s.category === category).map((s) => (
                  <li key={s.kind}>
                    <Link href={`/${s.kind}`} onClick={close} className="flex items-center gap-2.5 rounded px-2 py-1.5 hover:bg-subtle">
                      <ServiceTile service={s} />
                      <span className="grid">
                        <span className="font-medium">
                          {s.name}
                          <PreviewBadge kind={s.kind} />
                        </span>
                        <span className="text-xs text-muted">{s.summary}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      )}
    </Menu>
  )
}
