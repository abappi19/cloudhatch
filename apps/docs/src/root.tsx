import { RootProvider } from 'fumadocs-ui/provider/react-router'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import logoSvg from '../../../assets/logo.svg?url'
import logo16 from '../../../assets/logo-16.png?url'
import logo32 from '../../../assets/logo-32.png?url'
import logo180 from '../../../assets/logo-180.png?url'
import type { Route } from './+types/root'
import './app.css'
import { SearchDialog } from './components/search.component'
import NotFound from './routes/not-found'

export const links: Route.LinksFunction = () => [
  { rel: 'icon', href: logoSvg, type: 'image/svg+xml' },
  { rel: 'icon', href: logo32, type: 'image/png', sizes: '32x32' },
  { rel: 'icon', href: logo16, type: 'image/png', sizes: '16x16' },
  { rel: 'apple-touch-icon', href: logo180 },
]

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider search={{ SearchDialog }}>{children}</RootProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App() {
  return <Outlet />
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />
  return (
    <main className="mx-auto w-full max-w-[1400px] p-4 pt-16">
      <h1>Something went wrong</h1>
      <p>{error instanceof Error ? error.message : 'The page failed to load.'}</p>
    </main>
  )
}
