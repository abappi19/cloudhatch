import type { Engine } from '@cloudhatch/managed'
import type { Service } from './services.service'

/** The bucket an engine with `objectStorage` keeps data in: the service's own, or the project's one for the engine. */
export const bucketName = (service: Pick<Service, 'id' | 'engine'>, engine: Engine) => (engine.objectStorage === 'project' ? service.engine : service.id)
