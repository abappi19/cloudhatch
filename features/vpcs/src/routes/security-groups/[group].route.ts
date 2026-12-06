import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Rule } from '../../consts/schemas.const'
import { projectScope } from '../../middlewares/project.middleware'
import { deleteSecurityGroup, getSecurityGroup, setRules } from '../../services/security-groups/security-group.service'

export const securityGroupRoute = new Elysia()
  .use(guard)
  .use(projectScope)
  .get('/:group', ({ project, params }) => getSecurityGroup(project.id, params.group), { detail: { summary: 'Get a security group' } })
  .put('/:group', async ({ project, params, body, principal, status }) => status(202, await setRules(project.id, params.group, body, principal!.id)), {
    body: t.Object({ ingress: t.Array(Rule), egress: t.Array(Rule) }),
    detail: { summary: "Replace a security group's rules" },
  })
  .delete('/:group', async ({ project, params, principal, status }) => status(202, await deleteSecurityGroup(project.id, params.group, principal!.id)), {
    detail: { summary: 'Delete a security group no instance uses' },
  })
