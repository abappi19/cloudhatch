import { Elysia } from 'elysia'
import { openRoutes } from '@cloudhatch/core/middlewares/guard'
import { RENEW_CHECK_MS } from './consts/exposure.const'
import { publicMode } from './middlewares/public-mode.middleware'
import { rateLimit } from './middlewares/rate-limit.middleware'
import { securityHeaders } from './middlewares/security-headers.middleware'
import { exposureRoutes } from './routes/exposure'
import { acmeChallengeRoute } from './routes/well-known/acme-challenge.route'
import { renewIfDue } from './services/jobs/certificate.job'

openRoutes.add('GET /.well-known/acme-challenge/*')

let renewing: Timer | undefined

/** Security headers, rate limits and public mode for every route, the /v1/exposure settings, and certificate renewal. */
export const exposureFeature = new Elysia({ name: 'feature-exposure' })
  .use(securityHeaders)
  .use(rateLimit)
  .use(publicMode)
  .use(exposureRoutes)
  .use(acmeChallengeRoute)
  .onStart(() => {
    const check = () => renewIfDue().catch((error) => console.error(`Certificate renewal check failed: ${(error as Error).message}`))
    check()
    renewing = setInterval(check, RENEW_CHECK_MS)
  })
  .onStop(() => clearInterval(renewing))

export { httpApp } from './routes/http'
export { issueCertificate, tlsCertificate } from './services/acme.service'
export { exposureJobs } from './services/jobs/certificate.job'
export { getExposure } from './services/settings.service'
