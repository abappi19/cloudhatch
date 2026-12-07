import { Elysia } from 'elysia'
import { accessKeysRoutes } from './access-keys'
import { meRoutes } from './me'
import { sessionsRoute } from './sessions.route'
import { tokensRoutes } from './tokens'
import { totpRoutes } from './totp'
import { usersRoutes } from './users'

export const routes = new Elysia({ prefix: '/v1/iam' })
  .use(sessionsRoute)
  .use(meRoutes)
  .use(usersRoutes)
  .use(tokensRoutes)
  .use(accessKeysRoutes)
  .use(totpRoutes)
