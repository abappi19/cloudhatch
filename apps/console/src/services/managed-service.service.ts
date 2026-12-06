import { inProject } from '../queries/resource.query'
import type { CreateManagedServiceValues } from '../schemas/create-managed-service.schema'
import { ok } from './api.service'

export const createManagedService = (project: string, v: CreateManagedServiceValues) => ok(inProject(project)['managed-services'].post(v))
