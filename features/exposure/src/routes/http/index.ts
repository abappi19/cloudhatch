import { Elysia } from 'elysia'
import { publicUrl } from '@cloudhatch/core/utils/public-url'
import { consoleDomain } from '../../services/settings.service'
import { acmeChallengeRoute } from '../well-known/acme-challenge.route'

/**
 * The plain-HTTP listener for port 80: answers ACME HTTP-01 challenges and sends everything else to HTTPS
 * on the console's domain (or the public address, CLOUDHATCH_PUBLIC_URL or the host it was asked for).
 */
export const httpApp = new Elysia().use(acmeChallengeRoute).all('*', async ({ request, redirect }) => {
  const url = new URL(request.url)
  const host = (await consoleDomain()) ?? new URL(publicUrl(request)).hostname
  return redirect(`https://${host}${url.pathname}${url.search}`, 308)
})
