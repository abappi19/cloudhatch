import { Elysia } from 'elysia'
import { getExposure } from '../../services/settings.service'
import { acmeChallengeRoute } from '../well-known/acme-challenge.route'

/**
 * The plain-HTTP listener for port 80: answers ACME HTTP-01 challenges and sends everything else to HTTPS
 * on the exposure domain (or the host it was asked for, before a domain is set).
 */
export const httpApp = new Elysia().use(acmeChallengeRoute).all('*', async ({ request, redirect }) => {
  const url = new URL(request.url)
  const host = (await getExposure())?.domain ?? request.headers.get('host')?.replace(/:\d+$/, '') ?? url.hostname
  return redirect(`https://${host}${url.pathname}${url.search}`, 308)
})
