import { Elysia } from 'elysia'
import { openapi } from '@elysiajs/openapi'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { version } from '../package.json'
import { routes } from './routes'

// The guard first, so every route after it is private unless `isOpen` lists it. The spec is built from
// the routes' TypeBox schemas and served at /openapi/json (open), with a reference page at /openapi.
export const app = new Elysia()
  .use(guard)
  .use(openapi({ documentation: { info: { title: 'cloudhatch API', version } } }))
  .use(routes)

export type App = typeof app
