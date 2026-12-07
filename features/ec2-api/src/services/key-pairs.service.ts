import { createKeyPair, deleteKeyPair, listKeyPairs } from '@cloudhatch/feature-keypairs'
import type { Action, Caller } from '../types/caller.type'
import { list } from '../utils/query.util'
import { Ec2Error } from '../utils/xml.util'

const NAME = /^[A-Za-z0-9._-]{1,255}$/
const keyType = (type: string) => (type === 'ssh-ed25519' ? 'ed25519' : type === 'ssh-rsa' ? 'rsa' : type)

async function create({ projectId, actor }: Caller, name: string | undefined, publicKey?: string) {
  if (!name || !NAME.test(name)) throw new Ec2Error('InvalidParameterValue', 'KeyName must be 1 to 255 letters, digits, dots, dashes or underscores')
  const key = await createKeyPair(projectId, name, publicKey, actor)
  if (key === 'taken') throw new Ec2Error('InvalidKeyPair.Duplicate', `The keypair '${name}' already exists`)
  if (key === 'invalid') throw new Ec2Error('InvalidKey.Format', 'The public key is not an OpenSSH public key')
  return key
}

export const keyPairActions: Record<string, Action> = {
  async CreateKeyPair(caller, params) {
    if (params.KeyType && params.KeyType !== 'ed25519')
      throw new Ec2Error('InvalidParameterValue', 'Only ed25519 key pairs can be created; import an RSA key instead')
    const key = await create(caller, params.KeyName)
    return { keyName: key.name, keyFingerprint: key.fingerprint, keyMaterial: (key as { privateKey?: string }).privateKey, keyPairId: key.id }
  },
  async ImportKeyPair(caller, params) {
    const key = await create(caller, params.KeyName, Buffer.from(params.PublicKeyMaterial ?? '', 'base64').toString())
    return { keyName: key.name, keyFingerprint: key.fingerprint, keyPairId: key.id }
  },
  async DeleteKeyPair({ projectId, actor }, params) {
    const key = (await listKeyPairs(projectId)).find((k) => k.id === params.KeyPairId || k.name === params.KeyName)
    if (key) await deleteKeyPair(projectId, key.id, actor)
    return { return: true }
  },
  async DescribeKeyPairs({ projectId }, params) {
    const names = list(params, 'KeyName')
    const ids = list(params, 'KeyPairId')
    const all = await listKeyPairs(projectId)
    const missing = [...names.filter((n) => !all.some((k) => k.name === n)), ...ids.filter((id) => !all.some((k) => k.id === id))]
    if (missing.length) throw new Ec2Error('InvalidKeyPair.NotFound', `The key pairs '${missing.join(', ')}' do not exist`)
    return {
      keySet: all
        .filter((k) => (!names.length && !ids.length) || names.includes(k.name) || ids.includes(k.id))
        .map((k) => ({
          keyPairId: k.id,
          keyName: k.name,
          keyType: keyType(k.type),
          keyFingerprint: k.fingerprint,
          createTime: k.createdAt.toISOString(),
          publicKey: params.IncludePublicKey === 'true' ? k.publicKey : undefined,
        })),
    }
  },
}
