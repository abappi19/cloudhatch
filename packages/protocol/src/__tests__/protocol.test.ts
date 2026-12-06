import { expect, test } from 'vitest'
import { accepts, PROTOCOL } from '../consts/protocol.const'

test('the control plane accepts this protocol and the one before, nothing else', () => {
  expect(accepts(PROTOCOL)).toBe(true)
  expect(accepts(PROTOCOL - 1)).toBe(PROTOCOL - 1 >= 1)
  expect(accepts(PROTOCOL + 1)).toBe(false)
  expect(accepts(PROTOCOL - 2)).toBe(false)
  expect(accepts(0)).toBe(false)
})

test('a join token carries the join URL, the CA fingerprint and the secret', async () => {
  const { joinToken } = await import('../schemas/frames.schema')
  const token = joinToken.encode('https://cloud.example.com:9445', 'f1n9', 'abc123')
  expect(joinToken.decode(token)).toEqual({ url: 'https://cloud.example.com:9445', fingerprint: 'f1n9', secret: 'abc123' })
  expect(() => joinToken.decode('nonsense')).toThrow('That is not a cloudhatch join token.')
})
