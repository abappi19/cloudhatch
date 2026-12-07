import { type ReactNode, useEffect } from 'react'
import { Redirect, useLocation } from 'wouter'
import { findService } from '../../consts/services.const'
import { useProjects } from '../../hooks/use-resources'
import { useMe, useSetupState } from '../../hooks/use-session'
import { useConsole } from '../../stores/console.store'
import { Breadcrumbs } from './breadcrumbs.component'
import { TopBar } from './top-bar.component'

const Centered = ({ children }: { children: ReactNode }) => <p className="grid min-h-dvh place-items-center text-muted">{children}</p>

/**
 * The signed-in console: sends the visitor to setup or sign-in first when needed, picks a project, notes
 * the service visited for the home page, then shows the top bar, breadcrumbs and the screen.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const [path] = useLocation()
  const setup = useSetupState()
  const me = useMe()
  const projects = useProjects(!!me.data)
  const { project, setProject, visit } = useConsole()

  const kind = path.split('/')[1] ?? ''
  useEffect(() => {
    if (findService(kind)) visit(kind)
  }, [kind, visit])
  // The saved project, or the first one when it's gone or none was picked.
  const first = projects.data?.[0]?.id
  useEffect(() => {
    if (first && !projects.data!.some((p) => p.id === project)) setProject(first)
  }, [first, project, projects.data, setProject])

  if (setup.data?.needed) return <Redirect to="/setup" replace />
  if (setup.data && me.isSuccess && !me.data) return <Redirect to={`/sign-in?next=${encodeURIComponent(path)}`} replace />
  const error = setup.error ?? me.error ?? projects.error
  if (error) return <Centered>The console can't reach the API: {error.message}</Centered>
  if (!me.data || !project || !projects.data?.some((p) => p.id === project)) return <Centered>Loading…</Centered>

  return (
    <div className="min-h-dvh">
      <TopBar />
      {/* Keyed by project, so a screen's own state (filters, chosen rows) starts over in another project. */}
      <main key={project} className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6">
        <Breadcrumbs />
        {children}
      </main>
    </div>
  )
}
