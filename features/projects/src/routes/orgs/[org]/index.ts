import { Elysia, t } from 'elysia'
import { Name } from '../../../consts/name.const'
import { guard, isClusterAdmin } from '@cloudhatch/core/middlewares/guard'
import { record } from '@cloudhatch/feature-iam'
import { deleteOrg, getOrg, renameOrg } from '../../../services/orgs.service'
import { orgProjectsRoute } from './projects.route'

export const orgRoutes = new Elysia({ prefix: '/:org' })
  .use(guard)
  .get('', async ({ principal, params, status }) => (await getOrg(principal, params.org)) ?? status(404, { message: 'No such org.' }), {
    detail: { summary: 'Get an org' },
  })
  .patch(
    '',
    async ({ principal, params, body, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can rename orgs.' })
      const org = await renameOrg(params.org, body.name)
      if (!org) return status(404, { message: 'No such org.' })
      if (org === 'taken') return status(409, { message: `There is already an org called ${body.name}.` })
      await record(principal, { resourceType: 'org', resourceId: org.id, action: 'org.update', message: org.name })
      return org
    },
    { body: t.Object({ name: Name }), detail: { summary: 'Rename an org' } },
  )
  .delete(
    '',
    async ({ principal, params, status }) => {
      if (!isClusterAdmin(principal)) return status(403, { message: 'Only a cluster admin can delete orgs.' })
      const org = await deleteOrg(params.org)
      if (!org) return status(404, { message: 'No such org.' })
      if (org === 'not-empty') return status(409, { message: 'Delete the org’s projects first.' })
      await record(principal, { resourceType: 'org', resourceId: org.id, action: 'org.delete', message: org.name })
      return { ok: true }
    },
    { detail: { summary: 'Delete an org', description: 'Only an org with no projects left. Its name stays taken.' } },
  )
  .use(orgProjectsRoute)
