import { status } from 'elysia'
import { engines } from '@cloudhatch/managed'
import { deps } from '../deps.service'
import { run } from '../jobs/exec.service'
import { credentialsOf, loadService } from '../services.service'

/** A PostgreSQL name we accept for a database or user, so it needs no quoting beyond double quotes. */
export const PG_NAME = '^[a-z_][a-z0-9_]{0,62}$'

/**
 * Runs one SQL statement as the admin in the project's PostgreSQL service and returns its rows, one per
 * line, columns split by `|`. Answers 404, 400 or 409 for a service that isn't there, isn't PostgreSQL or
 * isn't available, and 409 when PostgreSQL refuses the statement.
 */
export async function psql(projectId: string, serviceId: string, statement: string) {
  const service = await loadService(serviceId).catch(() => undefined)
  if (!service || service.projectId !== projectId || service.status === 'deleted') throw status(404, 'Managed service not found')
  if (service.engine !== 'postgresql') throw status(400, 'Only a PostgreSQL service has databases and users')
  if (service.status !== 'available') throw status(409, 'The service must be available for this')
  const { username } = await credentialsOf(service)
  const command = { command: ['psql', '-U', username, '-d', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement] }
  const { exitCode, output } = await run(deps().incus(service.nodeId!), service.id, command)
  if (exitCode !== 0) throw status(409, `${engines.postgresql.title} refused it: check the name is free, or exists`)
  return (await output.text()).split('\n').filter(Boolean)
}
