import { Link, useLocation } from 'wouter'
import { findService } from '../../consts/services.const'

/** Console › Service › the resource, from the URL. Nothing on the home page. */
export function Breadcrumbs() {
  const [path] = useLocation()
  const [kind, id] = path.split('/').filter(Boolean)
  const service = kind ? findService(kind) : undefined
  if (!service) return null
  const crumbs: [string, string][] = [
    ['Console', '/'],
    [service.name, `/${kind}`],
  ]
  if (id) crumbs.push([id === 'new' ? 'Create' : id, path])
  return (
    <nav aria-label="Breadcrumbs" className="mb-3 text-sm">
      <ol className="flex flex-wrap items-center gap-1.5 text-muted">
        {crumbs.map(([label, href], i) => (
          <li key={href} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden>/</span>}
            {i === crumbs.length - 1 ? (
              <span aria-current="page" className={i === 2 && id !== 'new' ? 'font-mono text-xs text-fg' : 'text-fg'}>
                {label}
              </span>
            ) : (
              <Link href={href} className="text-accent hover:underline">
                {label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
