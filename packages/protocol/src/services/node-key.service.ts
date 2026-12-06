import * as x509 from '@peculiar/x509'

x509.cryptoProvider.set(crypto)
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const

/**
 * A new key for node `name`, and a certificate request for it, which the internal CA signs when the node
 * joins and when it renews. The key never leaves the node. (The control plane makes its own node's the
 * same way, in @cloudhatch/feature-pki.)
 */
export async function newNodeKey(name: string) {
  const keys = (await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify'])) as CryptoKeyPair
  const csr = await x509.Pkcs10CertificateRequestGenerator.create({ name: `CN=${name}`, keys, signingAlgorithm: ALGORITHM })
  const key = x509.PemConverter.encode(await crypto.subtle.exportKey('pkcs8', keys.privateKey), 'PRIVATE KEY')
  return { key, csr: csr.toString('pem') }
}

/** When the certificate (PEM) runs out. */
export const certificateExpires = (certificate: string) => new x509.X509Certificate(certificate).notAfter

/** How long before its certificate runs out an agent asks for a new one. */
export const RENEW_BEFORE_MS = 10 * 24 * 3600_000
