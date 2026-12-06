import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { metricNames } from '@cloudhatch/feature-metrics'
import { createGroup, deleteGroup, findGroup, listGroups, updateGroup } from '../services/groups.service'

const detail = (summary: string) => ({ tags: ['Compute'], summary })
const size = (description: string) => t.Integer({ minimum: 0, maximum: 100, description })
const seconds = (description: string) => t.Integer({ minimum: 0, maximum: 86_400, description })

// Everything but the name and the target group can be changed later.
const settings = {
  launchTemplate: t.Object({
    instanceType: t.String({ description: 'Such as `t-small`' }),
    image: t.String(),
    keyPairId: t.Optional(t.String()),
    userData: t.Optional(t.String({ description: 'cloud-init user data' })),
    subnetId: t.Optional(t.String()),
  }),
  minSize: size('The fewest instances'),
  maxSize: size('The most instances'),
  desiredCapacity: t.Optional(size('How many to run now; the policy moves it. Default: minSize')),
  targetMetric: t.Optional(t.UnionEnum(metricNames, { default: 'cpu' })),
  targetValue: t.Number({ exclusiveMinimum: 0, description: 'The average the policy keeps the metric near, such as 50 (% CPU)' }),
  scaleOutCooldownSeconds: t.Optional(seconds('Wait after a change before scaling out. Default 60')),
  scaleInCooldownSeconds: t.Optional(seconds('Wait after a change before scaling in. Default 300')),
  healthCheckGraceSeconds: t.Optional(seconds('Time a new instance has to start before it is checked and joins the target group. Default 300')),
}
const sizes = 'minSize ≤ desiredCapacity ≤ maxSize must hold'

export const groupsRoute = new Elysia({ prefix: '/v1/projects/:project/autoscaling-groups' })
  .use(guard)
  // ponytail: each project-scoped feature checks the project itself until features/projects exports a resolver.
  .onBeforeHandle(async ({ params, status }) => {
    const project = (params as { project: string }).project
    if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, project)).get())) return status(404, 'Project not found')
  })
  .get('/', ({ params }) => listGroups(params.project), { detail: detail('List the auto-scaling groups') })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      const group = await createGroup(params.project, body, principal!.id)
      if (group === 'sizes') return status(400, sizes)
      if (group === 'taken') return status(409, `An auto-scaling group named ${body.name} already exists`)
      return status(201, group)
    },
    {
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 63, pattern: '^[a-z0-9-]+$' }), ...settings }),
      detail: detail('Create an auto-scaling group'),
    },
  )
  .get('/:group', async ({ params, status }) => (await findGroup(params.project, params.group)) ?? status(404, 'Auto-scaling group not found'), {
    detail: detail('Get an auto-scaling group and its instances'),
  })
  .patch(
    '/:group',
    async ({ params, body, principal, status }) => {
      const group = await updateGroup(params.project, params.group, body, principal!.id)
      if (group === 'sizes') return status(400, sizes)
      return group ?? status(404, 'Auto-scaling group not found')
    },
    { body: t.Partial(t.Object(settings)), detail: detail('Change sizes or the scaling policy') },
  )
  .delete(
    '/:group',
    async ({ params, principal, status }) =>
      (await deleteGroup(params.project, params.group, principal!.id)) ? status(202) : status(404, 'Auto-scaling group not found'),
    { detail: detail('Delete an auto-scaling group and terminate its instances') },
  )
