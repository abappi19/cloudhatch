import { Elysia } from 'elysia'
import { accessKeysRoutes } from './access-keys'
import { meRoute } from './me.route'
import { sessionsRoute } from './sessions.route'
import { tokensRoutes } from './tokens'
import { totpRoutes } from './totp'
import { usersRoutes } from './users'

export const routes = new Elysia({ prefix: '/v1/iam' }).use(sessionsRoute).use(meRoute).use(usersRoutes).use(tokensRoutes).use(accessKeysRoutes).use(totpRoutes)
