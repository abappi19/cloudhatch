import { api, ok } from '../services/api.service'

/** The instance types, smallest first. */
export const listInstanceTypes = () => ok(api.v1['instance-types'].get())
