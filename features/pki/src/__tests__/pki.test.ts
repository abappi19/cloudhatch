import { afterAll, expect, test, vi } from 'vitest'
import * as x509 from '@peculiar/x509'
import { agentListenerTls, CertificateRefused, isRevoked, issueNodeCertificate, newNodeKey, revokeNodeCertificates } from '../index'
import { newSerial } from '../services/keys.service'

const tls = await agentListenerTls({ dns: ['localhost'], ips: ['127.0.0.1'] })
// The agent listener: only a client with a certificate from the internal CA gets an answer.
const server = Bun.serve({ port: 0, tls, fetch: () => new Response('hello node') })
afterAll(() => server.stop(true))

const dial = (client: { cert?: string; key?: string }) =>
  fetch(`https://localhost:${server.port}/`, { tls: { ca: tls.ca, ...client } } as RequestInit)
    .then((res) => res.text())
    .catch(() => 'refused')

test("a node's certificate names the node, is for client auth, and gets through the agent listener", async () => {
  const { key, csr } = await newNodeKey('node-a')
  const issued = await issueNodeCertificate('node-0123456789abcdef0', csr)
  const certificate = new x509.X509Certificate(issued.certificate)
  expect(certificate.subject).toBe('CN=node-0123456789abcdef0')
  expect(certificate.getExtension(x509.ExtendedKeyUsageExtension)?.usages).toEqual([x509.ExtendedKeyUsage.clientAuth])
  expect(await certificate.verify({ publicKey: new x509.X509Certificate(issued.ca).publicKey })).toBe(true)

  expect(await dial({ cert: issued.certificate, key })).toBe('hello node')
  expect(await dial({})).toBe('refused')
})

test('a certificate from another CA, or a request signed by another key, is refused', async () => {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const alg = { name: 'ECDSA', hash: 'SHA-256' }
  const stranger = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '01',
    name: 'CN=stranger',
    notBefore: new Date(Date.now() - 60_000),
    notAfter: new Date(Date.now() + 86_400_000),
    keys,
    signingAlgorithm: alg,
  })
  const key = x509.PemConverter.encode(await crypto.subtle.exportKey('pkcs8', keys.privateKey), 'PRIVATE KEY')
  expect(await dial({ cert: stranger.toString('pem'), key })).toBe('refused')

  // The same request with its subject changed after signing: its signature no longer matches.
  const { csr } = await newNodeKey('node-b')
  const der = Buffer.from(x509.PemConverter.decode(csr)[0]!)
  der[der.indexOf(Buffer.from('node-b'))] = 'm'.charCodeAt(0)
  await expect(issueNodeCertificate('node-b', x509.PemConverter.encode(der, 'CERTIFICATE REQUEST'))).rejects.toThrow(CertificateRefused)
  await expect(issueNodeCertificate('node-b', 'not a request')).rejects.toThrow()
})

test("a removed node's certificates are revoked, and it gets no new one", async () => {
  const { csr } = await newNodeKey('node-c')
  const issued = await issueNodeCertificate('node-c', csr)
  const serial = new x509.X509Certificate(issued.certificate).serialNumber
  expect(await isRevoked(serial)).toBe(false)
  await revokeNodeCertificates('node-c')
  expect(await isRevoked(serial)).toBe(true)
  await expect(issueNodeCertificate('node-c', csr)).rejects.toThrow(CertificateRefused)
})

test('a serial never starts with a zero byte, which a certificate would read back without', async () => {
  const zeros = vi.spyOn(crypto, 'getRandomValues').mockImplementationOnce((array) => (array as Uint8Array).fill(0))
  expect(newSerial()).toBe('01' + '00'.repeat(15))
  zeros.mockRestore()
  for (let i = 0; i < 2000; i++) expect(newSerial().startsWith('00')).toBe(false)
})
