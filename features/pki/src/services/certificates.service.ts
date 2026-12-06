import * as x509 from '@peculiar/x509'
import { hostname, networkInterfaces } from 'node:os'
import { and, eq, isNotNull } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { DAY_MS, NODE_CERT_DAYS, SERVER_CERT_DAYS } from '../consts/pki.const'
import { nodeCertificates } from '../db/pki.schema'
import { loadCa } from './ca.service'
import { ALGORITHM, keyToPem, newKeys, newSerial } from './keys.service'

export class CertificateRefused extends Error {}

const sign = async (opts: { subject: string; publicKey: x509.PublicKey | CryptoKey; days: number; extensions: x509.Extension[] }) => {
  const ca = await loadCa()
  const now = Date.now()
  const serial = newSerial()
  const certificate = await x509.X509CertificateGenerator.create({
    serialNumber: serial,
    subject: opts.subject,
    issuer: ca.certificate.subject,
    notBefore: new Date(now - 5 * 60 * 1000), // a node's clock a little behind still accepts it
    notAfter: new Date(now + opts.days * DAY_MS),
    publicKey: opts.publicKey,
    signingKey: ca.key,
    signingAlgorithm: ALGORITHM,
    extensions: [new x509.BasicConstraintsExtension(false, undefined, true), ...opts.extensions],
  })
  return { serial, certificate: certificate.toString('pem'), ca: ca.pem, expiresAt: certificate.notAfter }
}

/**
 * Signs a node agent's certificate request (from `newNodeKey`): a client certificate for the agent
 * listener, with the node's ID as its name. Refused for a node whose certificates were revoked (removed).
 */
export async function issueNodeCertificate(nodeId: string, csrPem: string) {
  const csr = new x509.Pkcs10CertificateRequest(csrPem)
  if (!(await csr.verify())) throw new CertificateRefused('The certificate request is not signed by its own key.')
  const [revoked] = await db
    .select({ serial: nodeCertificates.serial })
    .from(nodeCertificates)
    .where(and(eq(nodeCertificates.nodeId, nodeId), isNotNull(nodeCertificates.revokedAt)))
    .limit(1)
  if (revoked) throw new CertificateRefused(`Node ${nodeId} was removed; its certificates are revoked.`)
  const issued = await sign({
    subject: `CN=${nodeId}`,
    publicKey: csr.publicKey,
    days: NODE_CERT_DAYS,
    extensions: [
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.clientAuth]),
    ],
  })
  await db.insert(nodeCertificates).values({ serial: issued.serial, nodeId, expiresAt: issued.expiresAt })
  return { certificate: issued.certificate, ca: issued.ca, expiresAt: issued.expiresAt }
}

/** Revokes every certificate of a node, when it is removed: it can't renew, and isRevoked says so. */
export const revokeNodeCertificates = (nodeId: string) => db.update(nodeCertificates).set({ revokedAt: new Date() }).where(eq(nodeCertificates.nodeId, nodeId))

export const isRevoked = async (serial: string) =>
  Boolean((await db.select({ revokedAt: nodeCertificates.revokedAt }).from(nodeCertificates).where(eq(nodeCertificates.serial, serial)))[0]?.revokedAt)

// This machine's names and addresses, which agents may dial the control plane by.
const localNames = () => {
  const ips = Object.values(networkInterfaces())
    .flat()
    .map((i) => i?.address)
    .filter((a): a is string => !!a)
  return { dns: [...new Set([hostname(), 'localhost'])], ips: [...new Set(['127.0.0.1', ...ips])] }
}

/**
 * Bun `tls` options for the agent listener: a server certificate from the internal CA for this machine's
 * names, and only clients with a certificate from the same CA get through the handshake.
 *
 * ponytail: Bun gives a handler no access to the client's certificate, so the listener can't tell which
 * node's certificate it is or look up a revocation. The node's ID and secret still say which node it is,
 * and a removed node can't renew, so its certificate lapses within NODE_CERT_DAYS. Check `isRevoked`
 * per connection once Bun exposes the peer certificate.
 */
export async function agentListenerTls(names = localNames()) {
  const keys = await newKeys()
  const issued = await sign({
    subject: `CN=${names.dns[0]}`,
    publicKey: keys.publicKey,
    days: SERVER_CERT_DAYS,
    extensions: [
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.serverAuth]),
      new x509.SubjectAlternativeNameExtension([
        ...names.dns.map((value) => ({ type: 'dns' as const, value })),
        ...names.ips.map((value) => ({ type: 'ip' as const, value })),
      ]),
    ],
  })
  return { cert: issued.certificate, key: await keyToPem(keys.privateKey), ca: issued.ca, requestCert: true, rejectUnauthorized: true }
}
