import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { can } from '@cloudhatch/feature-projects'

// Every route under /v1/projects/:project here: the caller needs `snapshot.read` to read (viewer) and
// `snapshot.change` to change anything (editor), then the project must exist.
// ponytail: each project-scoped feature resolves the project itself until features/projects exports a resolver.
export const projectScope = new Elysia({ name: 'project-scope' }).use(guard).resolve({ as: 'scoped' }, async ({ params, principal, request, status }) => {
  const id = (params as { project: string }).project
  if (!(await can(principal ?? null, id, request.method === 'GET' ? 'snapshot.read' : 'snapshot.change'))) return status(403, 'Not allowed on this project')
  const [project] = await db.select().from(projects).where(eq(projects.id, id))
  if (!project) return status(404, 'Project not found')
  return { project }
})
