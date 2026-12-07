import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { registryJson } from '@cloudhatch/resources'

/** Every resource type a stack can declare, with its input as JSON Schema: for the console, the docs and the Terraform provider. */
export const resourceTypesRoute = new Elysia({ prefix: '/v1/resource-types', tags: ['Stacks'] })
  .use(guard)
  .get('/', () => registryJson(), { detail: { summary: 'List the resource types stacks can declare' } })
