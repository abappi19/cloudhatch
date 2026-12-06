import { eq } from 'drizzle-orm'
import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { db } from '@cloudhatch/db'
import { projects } from '@cloudhatch/db/schema/orgs.schema'
import { createKeyPair, deleteKeyPair, findKeyPair, listKeyPairs } from '../services/key-pairs.service'

const detail = (summary: string) => ({ tags: ['Compute'], summary })

export const keyPairsRoute = new Elysia({ prefix: '/v1/projects/:project/key-pairs' })
  .use(guard)
  // ponytail: each project-scoped feature checks the project itself until features/projects exports a resolver.
  .onBeforeHandle(async ({ params, status }) => {
    const project = (params as { project: string }).project
    if (!(await db.select({ id: projects.id }).from(projects).where(eq(projects.id, project)).get())) return status(404, 'Project not found')
  })
  .get('/', ({ params }) => listKeyPairs(params.project), { detail: detail('List the key pairs') })
  .post(
    '/',
    async ({ params, body, principal, status }) => {
      const result = await createKeyPair(params.project, body.name, body.publicKey, principal!.id)
      if (result === 'invalid') return status(400, 'The public key is not an OpenSSH public key')
      if (result === 'taken') return status(409, `A key pair named ${body.name} already exists`)
      return status(201, result)
    },
    {
      body: t.Object({
        name: t.String({ minLength: 1, maxLength: 255, pattern: '^[A-Za-z0-9._-]+$' }),
        publicKey: t.Optional(
          t.String({ description: 'An OpenSSH public key to import. Without one, a pair is generated and its private key returned once.' }),
        ),
      }),
      detail: detail('Import or create a key pair'),
    },
  )
  .get('/:id', async ({ params, status }) => (await findKeyPair(params.project, params.id)) ?? status(404, 'Key pair not found'), {
    detail: detail('Get a key pair'),
  })
  .delete(
    '/:id',
    async ({ params, principal, status }) =>
      (await deleteKeyPair(params.project, params.id, principal!.id)) ? status(204) : status(404, 'Key pair not found'),
    { detail: detail('Delete a key pair') },
  )
