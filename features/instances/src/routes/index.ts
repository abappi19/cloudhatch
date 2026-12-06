import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { projectScope } from '@cloudhatch/feature-projects'
import { instanceKinds } from '../db/instances.schema'
import { launchInstance } from '../services/instances/launch.service'
import { listInstances } from '../services/instances/instances.service'
import { instanceRoute } from './[id]'

export const instancesRoute = new Elysia({ prefix: '/v1/projects/:project/instances' })
  .use(guard)
  .use(projectScope('instance'))
  .get('/', ({ projectId }) => listInstances(projectId), { detail: { tags: ['Compute'], summary: 'List the instances' } })
  .post(
    '/',
    async ({ projectId, params, body, principal, status }) => {
      const result = await launchInstance(projectId, { kind: 'vm', ...body }, principal!.id)
      return 'error' in result ? status(400, result.error) : status(202, result.instance)
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        instanceType: t.String({ description: 'A name from /v1/instance-types, such as t-small' }),
        imageId: t.String({ description: 'A public image, such as debian-12, or one of the project’s own' }),
        kind: t.Optional(t.UnionEnum(instanceKinds, { default: 'vm' })),
        keyPairId: t.Optional(t.String()),
        userData: t.Optional(t.String({ maxLength: 16384, description: 'cloud-init user data' })),
        subnetId: t.Optional(t.String()),
        clientToken: t.Optional(t.String({ maxLength: 64, description: 'Launching again with the same token returns the same instance' })),
      }),
      detail: { tags: ['Compute'], summary: 'Launch an instance' },
    },
  )
  .use(instanceRoute)
