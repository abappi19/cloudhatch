import { Elysia } from 'elysia'
import { challenges } from '../../services/acme.service'

/** GET /.well-known/acme-challenge/:token: open, for the ACME CA, whatever name it is checking. */
export const acmeChallengeRoute = new Elysia().get(
  '/.well-known/acme-challenge/:token',
  ({ params, status }) => challenges.get(params.token) ?? status(404, 'No such challenge.'),
  {
    detail: { hide: true },
  },
)
