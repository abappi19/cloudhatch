import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { createDomain, deleteDomain, getDomain, listDomains } from '../../services/domains.service'

const detail = (summary: string) => ({ tags: ['Email'], summary })
const params = t.Object({ project: t.String() })
const domainParams = t.Object({ project: t.String(), domain: t.String() })

// /v1/projects/:project/email/domains
export const domainsRoute = new Elysia({ prefix: '/domains' })
  .use(guard)
  .get('/', ({ params }) => listDomains(params.project), { params, detail: detail('List the sending domains and the DNS records each needs') })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      const domain = await createDomain(params.project, body.name.toLowerCase(), principal!)
      return domain === 'taken' ? status(409, `${body.name} is already a sending domain in this project`) : status(201, domain)
    },
    {
      params,
      body: t.Object({
        name: t.String({
          pattern: '^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\\.)+[A-Za-z]{2,63}$',
          description: 'The domain, such as example.com',
        }),
      }),
      detail: detail('Add a sending domain: makes its DKIM key and starts checking its DNS'),
    },
  )
  .get('/:domain', async ({ params, status }) => (await getDomain(params.project, params.domain)) ?? status(404, 'Domain not found'), {
    params: domainParams,
    detail: detail('Get a sending domain, its status and its DNS records'),
  })
  .delete(
    '/:domain',
    async ({ params, principal, status }) => ((await deleteDomain(params.project, params.domain, principal!)) ? status(204) : status(404, 'Domain not found')),
    {
      params: domainParams,
      detail: detail('Delete a sending domain and its messages; the bounce log keeps their recipients'),
    },
  )
