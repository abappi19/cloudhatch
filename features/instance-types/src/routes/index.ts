import { Elysia } from 'elysia'
import { instanceTypes } from '../consts/instance-types.const'

export const instanceTypesRoute = new Elysia({ prefix: '/v1/instance-types' }).get('/', () => instanceTypes, {
  detail: { tags: ['Compute'], summary: 'List the instance types' },
})
