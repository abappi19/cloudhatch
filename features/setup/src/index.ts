import { Elysia } from 'elysia'
import { openRoutes } from '@cloudhatch/core/middlewares/guard'
import { setupRoute } from './routes/setup.route'
import { issueSetupToken } from './services/setup.service'

openRoutes.add('GET /v1/setup').add('POST /v1/setup')

// Until setup is done, each start prints a new setup token for the console's setup wizard.
export const setup = new Elysia({ name: 'feature-setup' })
  .onStart(async ({ server }) => {
    const token = await issueSetupToken()
    if (token) console.log(`Finish setting up cloudhatch at ${server?.url ?? 'the console'} with this one-time setup token:\n\n  ${token}\n`)
  })
  .use(setupRoute)

export { getCluster, issueSetupToken, setUp, type SetupInput } from './services/setup.service'
