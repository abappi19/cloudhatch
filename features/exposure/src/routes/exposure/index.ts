import { Elysia, t } from 'elysia'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { getUser, record } from '@cloudhatch/feature-iam'
import { requestCertificate } from '../../services/jobs/certificate.job'
import { getExposure, saveExposure } from '../../services/settings.service'
import { certificateRoute } from './certificate.route'

const view = async () => {
  const settings = await getExposure()
  return {
    domain: settings?.domain ?? null,
    email: settings?.email ?? null,
    public: settings?.public ?? false,
    certificateExpiresAt: settings?.certificateExpiresAt ?? null,
  }
}

export const exposureRoutes = new Elysia({ prefix: '/v1/exposure' })
  .use(guard)
  .onBeforeHandle(({ principal, status }) =>
    isClusterAdmin(principal ?? null) ? undefined : status(403, { message: 'Only a cluster admin can change how cloudhatch is exposed.' }),
  )
  .get('', view, { detail: { summary: 'How cloudhatch is served on the internet' } })
  .put(
    '',
    async ({ principal, body, status }) => {
      // Turning public mode on needs a signed-in admin with TOTP, or nobody could sign in as an admin after.
      if (body.public && (principal?.kind !== 'user' || !(await getUser(principal.id))?.totpEnabled))
        return status(409, { message: 'Turn on TOTP for your account before exposing cloudhatch publicly.' })
      const before = await getExposure()
      const domainChanged = body.domain !== undefined && body.domain !== before?.domain
      await saveExposure({ ...body, ...(domainChanged ? { certificate: null, privateKey: null, certificateExpiresAt: null } : {}) })
      if (domainChanged) await requestCertificate(principal!.id)
      await record(principal ?? null, { resourceType: 'exposure', resourceId: 'exposure', action: 'exposure.update', message: JSON.stringify(body) })
      return view()
    },
    {
      body: t.Object({
        domain: t.Optional(t.Union([t.String({ pattern: '^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$' }), t.Null()])),
        email: t.Optional(t.Union([t.String({ format: 'email', maxLength: 254 }), t.Null()])),
        public: t.Optional(t.Boolean()),
      }),
      detail: {
        summary: 'Change how cloudhatch is served on the internet',
        description: 'A new domain gets a certificate from Let’s Encrypt. Public mode refuses the admin token and makes cluster admins use TOTP.',
      },
    },
  )
  .use(certificateRoute)
