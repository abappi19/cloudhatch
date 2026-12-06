import { expect, test } from 'vitest'
import { minisignVerifies } from '../minisign.util'

// Made with `minisign -G -W` and `minisign -S -t 'cloudhatch 0.2.0'` over `content`.
const publicKey = 'RWQ9/wJsq8+yDCjpK05wM380chqodha5VXX5oMBI9Xos+gLdQPZ2dZ60'
const content = new TextEncoder().encode('abc123  cloudhatch-linux-x64.deb\n')
const signature = `untrusted comment: signature from minisign secret key
RUQ9/wJsq8+yDMD+YvhQdUp5MsEGd8j9jNKm0EDcSkb0rdQbWyQ8b0xeNvCWAcqoYhRKzlB9zNiCQZCxA6dr38QuokbtIDGEJQE=
trusted comment: cloudhatch 0.2.0
02/YzQ0arJyPbPX2a/AXIRO5bxELpsC0b3YFMQHLOrkckXBxjX8byZceSlKsZkoueci1VwGju8fZyUioLxSjDw==
`

test('accepts a signature minisign made, and nothing changed', async () => {
  expect(await minisignVerifies(content, signature, publicKey)).toBe(true)
  expect(await minisignVerifies(new TextEncoder().encode('abc124  cloudhatch-linux-x64.deb\n'), signature, publicKey)).toBe(false)
  expect(await minisignVerifies(content, signature.replace('cloudhatch 0.2.0', 'cloudhatch 9.9.9'), publicKey)).toBe(false)
  expect(await minisignVerifies(content, signature, 'RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3')).toBe(false)
  expect(await minisignVerifies(content, 'garbage', publicKey)).toBe(false)
})
