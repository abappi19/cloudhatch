import { api, ok } from '../services/api.service'

/** The resource types a stack template can declare, each with its properties as JSON Schema. */
export const listResourceTypes = () => ok(api.v1['resource-types'].get())
