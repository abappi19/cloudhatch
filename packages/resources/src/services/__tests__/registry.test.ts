import { expect, test } from 'vitest'
import { z } from 'zod'
import { registerResource, registryJson, resourceType } from '../registry.service'

const keyPair = {
  type: 'cloudhatch::compute::key-pair',
  description: 'An SSH key pair',
  input: z.object({ name: z.string(), publicKey: z.string().optional() }),
  outputs: { fingerprint: 'The key fingerprint' },
  create: async () => ({ id: 'kp-1', attributes: {} }),
  read: async () => undefined,
  delete: async () => {},
}

test('registers a type once and exports the registry as JSON Schema', () => {
  registerResource(keyPair)
  expect(resourceType('cloudhatch::compute::key-pair')).toBe(keyPair)
  expect(() => registerResource(keyPair)).toThrow('registered twice')
  expect(registryJson()).toEqual([
    {
      type: 'cloudhatch::compute::key-pair',
      description: 'An SSH key pair',
      input: expect.objectContaining({ type: 'object', required: ['name'], properties: { name: { type: 'string' }, publicKey: { type: 'string' } } }),
      outputs: { fingerprint: 'The key fingerprint' },
      replaceOn: [],
      updatable: false,
    },
  ])
})
