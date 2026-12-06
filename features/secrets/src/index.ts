import { permissions } from '@cloudhatch/feature-projects'
import { secretsRoute } from './routes'

// Reading a value takes an editor: viewers see that a secret exists, not what it holds.
permissions['secret.read'] ??= 'editor'

/** Secrets per project, with versions, sealed at rest, under /v1/projects/:project/secrets. */
export const secretsFeature = secretsRoute

export { secretVersions, secrets } from './db/secrets.schema'
export { putSecret, removeSecret, secretValue } from './services/secrets.service'
