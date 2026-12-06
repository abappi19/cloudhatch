import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { putSecret, removeSecret, secretValue } from '@cloudhatch/feature-secrets'
import type { TokenAuth } from '@cloudhatch/managed'
import type { Service } from '../services.service'

// A registry checks the tokens the API signs with the service's own ES256 key, kept in the project's secrets.
const keySecret = (service: Pick<Service, 'id'>) => `managed-services/${service.id}/token-key`
const b64url = (data: string | Buffer) => Buffer.from(data).toString('base64url')

/** Makes the service's signing key. */
export async function makeTokenKey(service: Pick<Service, 'id' | 'projectId' | 'name'>) {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
  await putSecret(service.projectId, keySecret(service), pem, null, `The key that signs sign-in tokens for managed service ${service.name}`)
}

export const removeTokenKey = (service: Pick<Service, 'id' | 'projectId'>) => removeSecret(service.projectId, keySecret(service))

async function privateKeyOf(service: Pick<Service, 'id' | 'projectId'>) {
  const pem = await secretValue(service.projectId, keySecret(service))
  if (!pem) throw new Error(`The signing key of managed service ${service.id} is missing from the project's secrets`)
  return createPrivateKey(pem)
}

/** What the engine needs to check tokens: where clients get them, and the public half of the key. */
export const tokenAuthOf = async (service: Pick<Service, 'id' | 'projectId'>, realm: string): Promise<TokenAuth> => ({
  serviceId: service.id,
  realm,
  publicKey: createPublicKey(await privateKeyOf(service))
    .export({ type: 'spki', format: 'pem' })
    .toString(),
})

export type Access = { type: string; name: string; actions: string[] }

/** A token for `subject` with `access`, valid for `ttl` seconds: an ES256 JWT in the registry token format. */
export async function signToken(service: Pick<Service, 'id' | 'projectId'>, subject: string, access: Access[], ttl = 300) {
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT' }))
  const claims = b64url(
    JSON.stringify({ iss: 'cloudhatch', sub: subject, aud: service.id, iat: now, nbf: now, exp: now + ttl, jti: crypto.randomUUID(), access }),
  )
  const signature = sign('sha256', Buffer.from(`${header}.${claims}`), { key: await privateKeyOf(service), dsaEncoding: 'ieee-p1363' })
  return `${header}.${claims}.${b64url(signature)}`
}
