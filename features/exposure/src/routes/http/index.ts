import { Elysia } from 'elysia'
import { challenges } from '../../services/acme.service'
import { getExposure } from '../../services/settings.service'

/**
 * The plain-HTTP listener for port 80: answers ACME HTTP-01 challenges and sends everything else to HTTPS
 * on the exposure domain (or the host it was asked for, before a domain is set).
 */
export const httpApp = new Elysia()
  .get('/.well-known/acme-challenge/:token', ({ params, status }) => challenges.get(params.token) ?? status(404, 'No such challenge.'))
  .all('*', async ({ request, redirect }) => {
    const url = new URL(request.url)
    const host = (await getExposure())?.domain ?? request.headers.get('host')?.replace(/:\d+$/, '') ?? url.hostname
    return redirect(`https://${host}${url.pathname}${url.search}`, 308)
  })
