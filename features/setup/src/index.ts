import { Elysia } from 'elysia'
import { openRoutes } from '@cloudhatch/core/middlewares/guard'
import { setupRoute } from './routes/setup.route'
import { issueSetupToken } from './services/setup.service'

openRoutes.add('GET /v1/setup').add('POST /v1/setup')

// Until setup is done, a start run from a terminal prints a new setup token for the console's setup wizard. Under systemd
// (which sets INVOCATION_ID) nothing secret goes in the log: `cloudhatch setup-token` makes one on demand.
export const setup = new Elysia({ name: 'feature-setup' })
  .onStart(async ({ server }) => {
    if (process.env.INVOCATION_ID) return
    const token = await issueSetupToken()
    if (token) console.log(`Finish setting up cloudhatch at ${server?.url ?? 'the console'} with this one-time setup token:\n\n  ${token}\n`)
  })
  .use(setupRoute)

export { getCluster, issueSetupToken, setUp, type SetupInput } from './services/setup.service'
