import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { can } from '@cloudhatch/feature-projects'

// Every route under /v1/projects/:project here: the caller needs `compute.read` to read (viewer) and
// `compute.change` to change anything (editor), then the project must exist.
// ponytail: each project-scoped feature resolves the project itself until features/projects exports a resolver.
export const projectScope = new Elysia({ name: 'instances-project-scope' })
  .use(guard)
  .resolve({ as: 'scoped' }, async ({ params, principal, request, status }) => {
    const id = (params as { project: string }).project
    if (!(await can(principal ?? null, id, request.method === 'GET' ? 'compute.read' : 'compute.change'))) return status(403, 'Not allowed on this project')
    if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).get())) return status(404, 'Project not found')
    return { projectId: id }
  })
