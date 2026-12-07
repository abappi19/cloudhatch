import { expect, test } from 'vitest'
import { publicUrl } from '../public-url.util'

test('the public URL is the configured one, else the origin of the request', () => {
  const request = new Request('http://10.0.0.5:8080/v1/nodes/join-tokens')
  expect(publicUrl(request, undefined)).toBe('http://10.0.0.5:8080')
  expect(publicUrl(request, 'https://cloud.example.com/')).toBe('https://cloud.example.com')
})
