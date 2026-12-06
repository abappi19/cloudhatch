import { eq } from 'drizzle-orm'
import { Elysia } from 'elysia'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'

// ponytail: each project-scoped feature checks the project itself until features/projects exports a resolver.
/** Answers 404 for a `:project` that doesn't exist, before any route under /v1/projects/:project. */
export const projectScope = new Elysia({ name: 'managed-project-scope' }).onBeforeHandle({ as: 'scoped' }, async ({ params, status }) => {
  const id = (params as { project: string }).project
  if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, id)).get())) return status(404, 'Project not found')
})
