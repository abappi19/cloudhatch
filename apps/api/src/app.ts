import { Elysia } from 'elysia'
import { openapi } from '@elysiajs/openapi'
import { arns } from '@cloudhatch/core/middlewares/arn'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { version } from '../package.json'
import { routes } from './routes'
import { worker } from './worker'
import './heartbeat'
import './incus-member'

// The guard first, so every route after it is private unless `isOpen` lists it. The spec is built from
// the routes' TypeBox schemas and served at /openapi/json (open), with a reference page at /openapi. The job
// worker starts and stops with the server.
export const app = new Elysia()
  .use(guard)
  .use(arns)
  .use(openapi({ documentation: { info: { title: 'cloudhatch API', version } } }))
  .use(routes)
  .use(worker)

export type App = typeof app
