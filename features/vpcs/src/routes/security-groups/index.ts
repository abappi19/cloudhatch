import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Name, Rule } from '../../consts/schemas.const'
import { projectScope } from '../../middlewares/project.middleware'
import { createSecurityGroup, listSecurityGroups } from '../../services/security-groups/security-group.service'
import { securityGroupRoute } from './[group].route'

export const securityGroupsRoutes = new Elysia({ prefix: '/security-groups', tags: ['Security groups'] })
  .use(guard)
  .use(projectScope)
  .get('/', ({ project }) => listSecurityGroups(project.id), { detail: { summary: 'List security groups' } })
  .post('/', async ({ project, body, principal, status }) => status(202, await createSecurityGroup(project.id, body, principal!.id)), {
    body: t.Object({
      vpcId: t.String(),
      name: Name,
      description: t.Optional(t.String()),
      ingress: t.Optional(t.Array(Rule, { description: 'Default: none' })),
      egress: t.Optional(t.Array(Rule, { description: 'Default: all traffic to anywhere' })),
    }),
    detail: { summary: 'Create a security group' },
  })
  .use(securityGroupRoute)
