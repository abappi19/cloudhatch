import { Elysia, t } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { projectScope } from '@cloudhatch/feature-projects'
import { createKeyPair, deleteKeyPair, findKeyPair, listKeyPairs } from '../services/key-pairs.service'

const detail = (summary: string) => ({ tags: ['Compute'], summary })

export const keyPairsRoute = new Elysia({ prefix: '/v1/projects/:project/key-pairs' })
  .use(guard)
  .use(projectScope('key-pair'))
  .get('/', ({ projectId }) => listKeyPairs(projectId), { detail: detail('List the key pairs') })
  .post(
    '/',
    async ({ projectId, params, body, principal, status }) => {
      const result = await createKeyPair(projectId, body.name, body.publicKey, principal!.id)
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
  .get('/:id', async ({ projectId, params, status }) => (await findKeyPair(projectId, params.id)) ?? status(404, 'Key pair not found'), {
    detail: detail('Get a key pair'),
  })
  .delete(
    '/:id',
    async ({ projectId, params, principal, status }) =>
      (await deleteKeyPair(projectId, params.id, principal!.id)) ? status(204) : status(404, 'Key pair not found'),
    { detail: detail('Delete a key pair') },
  )
