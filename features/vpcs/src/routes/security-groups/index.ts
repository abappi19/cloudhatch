import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { Name, Rule } from '../../consts/schemas.const'
import { projectScope } from '@cloudhatch/feature-projects'
import { createSecurityGroup, listSecurityGroups } from '../../services/security-groups/security-group.service'
import { securityGroupRoute } from './[group].route'

export const securityGroupsRoutes = new Elysia({ prefix: '/security-groups', tags: ['Security groups'] })
  .use(guard)
  .use(projectScope('network'))
  .get('/', ({ projectId }) => listSecurityGroups(projectId), { detail: { summary: 'List security groups' } })
  .post('/', async ({ projectId, body, principal, status }) => status(202, await createSecurityGroup(projectId, body, principal!.id)), {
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
