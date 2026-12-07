import { guard } from '@cloudhatch/core/middlewares/guard'
import { Elysia, t } from 'elysia'
import { projectScope } from '@cloudhatch/feature-projects'
import { InstanceSchema } from '../consts/instance-schema.const'
import { instanceKinds } from '../db/instances.schema'
import { describeInstance } from '../services/instances/network.service'
import { launchInstance } from '../services/instances/launch.service'
import { listInstances } from '../services/instances/instances.service'
import { instanceRoute } from './[id]'

export const instancesRoute = new Elysia({ prefix: '/v1/projects/:project/instances' })
  .use(guard)
  .use(projectScope('instance'))
  .get('/', async ({ projectId }) => Promise.all((await listInstances(projectId)).map(describeInstance)), {
    response: { 200: t.Array(InstanceSchema) },
    detail: { tags: ['Compute'], summary: 'List the instances' },
  })
  .post(
    '/',
    async ({ projectId, params, body, principal, status }) => {
      const result = await launchInstance(projectId, { kind: 'vm', ...body }, principal!.id)
      return 'error' in result
        ? status('conflict' in result ? 409 : String(result.error).endsWith('quota is used up') ? 403 : 400, String(result.error))
        : status(202, await describeInstance(result.instance))
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255 }),
        instanceType: t.String({ description: 'A name from /v1/instance-types, such as t2.small' }),
        imageId: t.String({ description: 'A public image, such as debian-12, or one of the project’s own' }),
        kind: t.Optional(t.UnionEnum(instanceKinds, { default: 'vm' })),
        keyPairId: t.Optional(t.String()),
        userData: t.Optional(t.String({ maxLength: 16384, description: 'cloud-init user data' })),
        subnetId: t.Optional(t.String()),
        securityGroupIds: t.Optional(t.Array(t.String(), { description: 'Security groups for its network interface; needs subnetId' })),
        rootDiskGb: t.Optional(t.Integer({ minimum: 1, maximum: 65536, description: 'The root disk in GB; the instance type’s when left out' })),
        clientToken: t.Optional(t.String({ maxLength: 64, description: 'Launching again with the same token returns the same instance' })),
      }),
      response: { 202: InstanceSchema, 400: t.String(), 403: t.String(), 409: t.String() },
      detail: { tags: ['Compute'], summary: 'Launch an instance' },
    },
  )
  .use(instanceRoute)
