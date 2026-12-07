import { useProjects } from '../../hooks/use-resources'
import { useConsole } from '../../stores/console.store'
import { Icon } from '../ui/icon.ui'
import { Menu, menuItemClass } from '../ui/menu.ui'

/** The project every screen shows. */
export function ProjectSwitcher() {
  const { data: projects } = useProjects()
  const { project, setProject } = useConsole()
  const current = projects?.find((p) => p.id === project)
  return (
    <Menu
      label="Project"
      className="flex h-8 cursor-pointer items-center gap-1.5 rounded border border-bar-line px-2.5 text-bar-fg hover:border-bar-muted"
      trigger={
        <>
          <span className="hidden text-bar-muted md:inline">Project</span>
          <span className="max-w-32 truncate font-medium">{current?.name ?? '…'}</span>
          <Icon name="down" className="size-3.5" />
        </>
      }
    >
      {(close) =>
        projects?.map((p) => (
          <button
            key={p.id}
            type="button"
            className={menuItemClass}
            aria-current={p.id === project}
            onClick={() => {
              setProject(p.id)
              close()
            }}
          >
            <Icon name="check" className={p.id === project ? '' : 'invisible'} />
            <span className="grid">
              {p.name}
              <span className="font-mono text-xs text-muted">{p.id}</span>
            </span>
          </button>
        ))
      }
    </Menu>
  )
}
