import { Brand } from './brand.component'
import { NotificationsMenu } from './notifications-menu.component'
import { ProjectSwitcher } from './project-switcher.component'
import { ServiceSearch } from './service-search.component'
import { ServicesMenu } from './services-menu.component'
import { UserMenu } from './user-menu.component'

/** The bar across the top of every signed-in page. */
export function TopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-bar-line bg-bar px-2 text-bar-fg sm:gap-3 sm:px-4">
      <Brand />
      <ServicesMenu />
      <div className="flex min-w-0 flex-1 justify-center">
        <ServiceSearch />
      </div>
      <ProjectSwitcher />
      <NotificationsMenu />
      <UserMenu />
    </header>
  )
}
