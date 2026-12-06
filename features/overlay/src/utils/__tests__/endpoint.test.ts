import { expect, test } from 'vitest'
import { pickEndpoint } from '../endpoint.util'

test('prefers a public address, then a LAN one, never loopback, link-local or the overlay', () => {
  expect(pickEndpoint(['192.168.1.5', '198.51.100.7'])).toEqual({ endpoint: '198.51.100.7:51820', public: true })
  expect(pickEndpoint(['100.96.0.3', '127.0.0.1', '10.0.0.4'])).toEqual({ endpoint: '10.0.0.4:51820', public: false })
  expect(pickEndpoint(['100.70.1.1'])).toEqual({ endpoint: '100.70.1.1:51820', public: false })
  expect(pickEndpoint([])).toEqual({ endpoint: null, public: false })
})
