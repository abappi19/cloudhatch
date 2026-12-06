import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { permissions, registerProjectHooks, type ProjectHooks } from '@cloudhatch/feature-projects'
import { secrets } from './db/secrets.schema'
import { secretsRoute } from './routes'
import './resources/secret.resource'

// Reading a value takes an editor: viewers see that a secret exists, not what it holds.
permissions['secret.read'] ??= 'editor'

// A deleted project's secrets go with it (their versions cascade).
export const secretsProjectHooks: ProjectHooks = {
  name: 'secrets',
  onProjectDelete: async (projectId) => {
    await db.delete(secrets).where(eq(secrets.projectId, projectId))
  },
}
registerProjectHooks(secretsProjectHooks)

/** Secrets per project, with versions, sealed at rest, under /v1/projects/:project/secrets. */
export const secretsFeature = secretsRoute

export { secretVersions, secrets } from './db/secrets.schema'
export { putSecret, removeSecret, secretValue } from './services/secrets.service'
