import { Elysia, t } from 'elysia'
import { Name } from '../../consts/name.const'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { createOrg, listOrgs } from '../../services/orgs.service'
import { orgRoutes } from './[org]'

export const orgsRoutes = new Elysia({ prefix: '/orgs' })
  .use(guard)
  .get('', ({ principal }) => listOrgs(principal), {
    detail: { summary: 'List orgs', description: 'The orgs you have a project in; every org for a cluster admin.' },
  })
  .post(
    '',
    async ({ principal, body, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can add orgs.' })
      const org = await createOrg(body.name)
      if (!org) return status(409, { message: `There is already an org called ${body.name}.` })
      await record(principal, { resourceType: 'org', resourceId: org.id, action: 'org.create', message: org.name })
      return status(201, org)
    },
    { body: t.Object({ name: Name }), detail: { summary: 'Add an org' } },
  )
  .use(orgRoutes)
