import * as x509 from '@peculiar/x509'

// ECDSA P-256 with SHA-256 throughout, through the runtime's WebCrypto.
x509.cryptoProvider.set(crypto)
export const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const

export const newKeys = () => crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']) as Promise<CryptoKeyPair>

export const keyToPem = async (key: CryptoKey) => x509.PemConverter.encode(await crypto.subtle.exportKey('pkcs8', key), 'PRIVATE KEY')

export const pemToKey = (pem: string) => crypto.subtle.importKey('pkcs8', x509.PemConverter.decode(pem)[0]!, ALGORITHM, false, ['sign'])

/** A random positive serial number, hex. */
export const newSerial = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[0] = bytes[0]! & 0x7f || 1 // positive, and never 00: a DER integer drops a leading zero byte, so the cert would read back a different serial
  return Buffer.from(bytes).toString('hex')
}

/**
 * A node agent's key and the certificate request it sends when it joins: run on the node, where the key
 * stays. `name` is only a label; the control plane puts the node's ID in the certificate.
 */
export async function newNodeKey(name: string) {
  const keys = await newKeys()
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: `CN=${name}`, keys, signingAlgorithm: ALGORITHM })
  return { key: await keyToPem(keys.privateKey), csr: csr.toString('pem') }
}
