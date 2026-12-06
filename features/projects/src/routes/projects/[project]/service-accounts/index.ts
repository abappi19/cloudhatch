import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { record, roles } from '@cloudhatch/feature-iam'
import { Name } from '../../../../consts/name.const'
import { projectScope } from '../../../../middlewares/project-scope.middleware'
import { addServiceAccount, listServiceAccounts } from '../../../../services/service-accounts.service'
import { serviceAccountRoutes } from './[account]'

// Service accounts: principals for Terraform and CI that belong to one project and sign in only with the
// API tokens and access keys a project admin makes for them.
export const serviceAccountsRoutes = new Elysia({ prefix: '/service-accounts' })
  .use(guard)
  .use(projectScope('service-account'))
  .get('', ({ projectId }) => listServiceAccounts(projectId), { detail: { summary: "List a project's service accounts" } })
  .post(
    '',
    async ({ principal, projectId, body, status }) => {
      const account = await addServiceAccount(projectId, body.name, body.role)
      if (!account) return status(409, { message: `This project already has a service account called ${body.name}.` })
      await record(principal, {
        resourceType: 'service-account',
        resourceId: account.id,
        projectId,
        action: 'service-account.create',
        message: `${body.name} ${body.role}`,
      })
      return status(201, account)
    },
    {
      body: t.Object({ name: Name, role: t.UnionEnum(roles) }),
      detail: { summary: 'Add a service account', description: 'With a role on this project only.' },
    },
  )
  .use(serviceAccountRoutes)
