import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { Link } from 'react-router'
import { baseOptions } from '../consts/site.const'

export const meta = () => [{ title: 'Page not found' }]

export default function NotFound() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="flex flex-1 flex-col items-center justify-center p-4 text-center">
        <h1 className="mb-2 text-xl font-bold">Page not found</h1>
        <Link className="rounded-full bg-fd-primary px-4 py-2.5 text-sm font-medium text-fd-primary-foreground" to="/docs">
          Back to the docs
        </Link>
      </div>
    </HomeLayout>
  )
}
