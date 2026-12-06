import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Rule } from '../../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { deleteSecurityGroup, getSecurityGroup, setRules } from '../../services/security-groups/security-group.service'

export const securityGroupRoute = new Elysia()
  .use(guard)
  .use(projectScope('network'))
  .get('/:group', ({ projectId, params }) => getSecurityGroup(projectId, params.group), { detail: { summary: 'Get a security group' } })
  .put('/:group', async ({ projectId, params, body, principal, status }) => status(202, await setRules(projectId, params.group, body, principal!.id)), {
    body: t.Object({ ingress: t.Array(Rule), egress: t.Array(Rule) }),
    detail: { summary: "Replace a security group's rules" },
  })
  .delete('/:group', async ({ projectId, params, principal, status }) => status(202, await deleteSecurityGroup(projectId, params.group, principal!.id)), {
    detail: { summary: 'Delete a security group no instance uses' },
  })
