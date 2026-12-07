import { Link, useLocation } from 'wouter'
import { useMe, useSignOut } from '../../hooks/use-session'
import { type Theme, useTheme } from '../../hooks/use-theme'
import { cn } from '../../utils/cn.util'
import { Icon } from '../ui/icon.ui'
import { Menu, menuItemClass } from '../ui/menu.ui'

const THEMES: [Theme, string][] = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

/** Who is signed in, the theme, and signing out. */
export function UserMenu() {
  const { data: me } = useMe()
  const [theme, setTheme] = useTheme()
  const signOut = useSignOut()
  const [, navigate] = useLocation()
  return (
    <Menu
      label="Account"
      align="right"
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded px-2 text-bar-fg hover:bg-white/10"
      trigger={
        <>
          <Icon name="user" />
          <span className="hidden max-w-28 truncate sm:inline">{me?.username}</span>
        </>
      }
    >
      {(close) => (
        <>
          <p className="px-2.5 py-1.5">
            Signed in as <strong>{me?.username}</strong>
            {me?.admin && <span className="block text-xs text-muted">Cluster admin</span>}
          </p>
          <Link href="/account" onClick={close} className={menuItemClass}>
            Your account and two-factor sign-in
          </Link>
          <fieldset className="border-y border-line px-2.5 py-2">
            <legend className="sr-only">Theme</legend>
            <div className="flex rounded border border-line p-0.5">
              {THEMES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                  className={cn('flex-1 cursor-pointer rounded px-2 py-1 text-xs', theme === value ? 'bg-subtle font-semibold' : 'text-muted')}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <button
            type="button"
            className={menuItemClass}
            onClick={() =>
              signOut.mutate(undefined, {
                onSuccess: () => {
                  close()
                  navigate(`/sign-in?next=${encodeURIComponent(location.pathname)}`)
                },
              })
            }
          >
            Sign out
          </button>
        </>
      )}
    </Menu>
  )
}
