import type { CreateUserValues } from '../schemas/create-user.schema'
import { api, ok } from './api.service'

export const createUser = (_project: string, v: CreateUserValues) => ok(api.v1.iam.users.post(v))
