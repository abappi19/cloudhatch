import { HomeLayout } from 'fumadocs-ui/layouts/home'
import { Link } from 'react-router'
import { baseOptions, siteName } from '../consts/site.const'

export const meta = () => [{ title: `${siteName} docs` }, { name: 'description', content: 'How to install and use cloudhatch, a self-hosted cloud.' }]

export default function Home() {
  return (
    <HomeLayout {...baseOptions()}>
      <div className="flex flex-1 flex-col items-center justify-center p-4 text-center">
        <h1 className="mb-2 text-xl font-bold">cloudhatch docs</h1>
        <p className="mb-4 text-fd-muted-foreground">
          Install cloudhatch on your own machines and run instances, networks and managed services from one console and API.
        </p>
        <Link className="rounded-full bg-fd-primary px-4 py-2.5 text-sm font-medium text-fd-primary-foreground" to="/docs">
          Read the docs
        </Link>
      </div>
    </HomeLayout>
  )
}
