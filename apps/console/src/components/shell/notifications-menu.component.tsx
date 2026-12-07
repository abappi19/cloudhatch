import { useActivity } from '../../hooks/use-resources'
import { Icon } from '../ui/icon.ui'
import { Menu } from '../ui/menu.ui'
import { Time } from '../ui/time.ui'
import { Link } from 'wouter'

const failed = (action: string) => action.endsWith('.failed')
const lastDay = (at: Date | string) => new Date(at).getTime() > Date.now() - 86_400_000

/** The project's latest activity, with a dot when something failed in the last day. */
export function NotificationsMenu() {
  const { data } = useActivity()
  const latest = data?.items.slice(0, 6) ?? []
  const alert = latest.some((a) => failed(a.action) && lastDay(a.createdAt))
  return (
    <Menu
      label="Notifications"
      align="right"
      panelClassName="w-80"
      className="relative grid size-8 cursor-pointer place-items-center rounded text-bar-fg hover:bg-white/10"
      trigger={
        <>
          <Icon name="bell" />
          {alert && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-hatch" />}
        </>
      }
    >
      {(close) => (
        <>
          <ul className="divide-y divide-line">
            {latest.map((a) => (
              <li key={a.id} className="grid gap-0.5 px-2.5 py-2">
                <span className={failed(a.action) ? 'text-danger' : ''}>{a.message ?? a.action}</span>
                <span className="text-xs text-muted">
                  {a.actor}, <Time iso={a.createdAt} />
                </span>
              </li>
            ))}
            {!latest.length && <li className="px-2.5 py-4 text-center text-muted">Nothing has happened in this project yet.</li>}
          </ul>
          <Link href="/activity" onClick={close} className="block border-t border-line px-2.5 py-2 text-accent hover:underline">
            All activity
          </Link>
        </>
      )}
    </Menu>
  )
}
