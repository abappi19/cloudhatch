import { status } from 'elysia'
import { engines, type EngineName } from '@cloudhatch/managed'
import { deps } from '../deps.service'
import { run } from '../jobs/exec.service'
import { credentialsOf, loadService } from '../services.service'

/** A database or user name we accept, so it needs no quoting beyond the engine's identifier quotes. */
export const SQL_NAME = '^[a-z_][a-z0-9_]{0,62}$'

/**
 * Runs one statement of the engine's SQL dialect as the admin in the project's service and returns its
 * rows, split into columns. Answers 404, 400 or 409 for a service that isn't there, has no SQL or isn't
 * available, and 409 when the engine refuses the statement.
 */
export async function runSql(projectId: string, serviceId: string, statement: (sql: NonNullable<(typeof engines)[EngineName]['sql']>) => string) {
  const service = await loadService(serviceId).catch(() => undefined)
  if (!service || service.projectId !== projectId || service.status === 'deleted') throw status(404, 'Managed service not found')
  const engine = engines[service.engine as EngineName]
  if (!engine.sql) throw status(400, `A ${engine.title} service has no databases and users`)
  if (service.status !== 'available') throw status(409, 'The service must be available for this')
  const { exitCode, output } = await run(deps().incus(service.nodeId!), service.id, engine.sql.client(await credentialsOf(service), statement(engine.sql)))
  if (exitCode !== 0) throw status(409, `${engine.title} refused it: check the name is free, or exists`)
  return (await output.text())
    .split('\n')
    .filter(Boolean)
    .map((row) => row.split(engine.sql!.separator))
}
