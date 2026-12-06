import * as x509 from '@peculiar/x509'
import { eq } from 'drizzle-orm'
import { db } from '@cloudhatch/db'
import { seal, unseal } from '@cloudhatch/feature-iam'
import { CA_YEARS, DAY_MS } from '../consts/pki.const'
import { pkiCa } from '../db/pki.schema'
import { ALGORITHM, keyToPem, newKeys, newSerial, pemToKey } from './keys.service'

/** The internal CA's certificate and signing key, made the first time it is needed. */
export async function loadCa() {
  let [row] = await db.select().from(pkiCa).where(eq(pkiCa.id, 1))
  if (!row) {
    const keys = await newKeys()
    const now = Date.now()
    const certificate = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: newSerial(),
      name: 'CN=cloudhatch internal CA',
      notBefore: new Date(now - 5 * 60 * 1000),
      notAfter: new Date(now + CA_YEARS * 365 * DAY_MS),
      keys,
      signingAlgorithm: ALGORITHM,
      extensions: [
        new x509.BasicConstraintsExtension(true, 0, true),
        new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
      ],
    })
    // Two processes starting at once: the first insert wins, and both read the row back.
    await db
      .insert(pkiCa)
      .values({ id: 1, certificate: certificate.toString('pem'), privateKey: seal(await keyToPem(keys.privateKey)) })
      .onConflictDoNothing()
    ;[row] = await db.select().from(pkiCa).where(eq(pkiCa.id, 1))
  }
  return { pem: row!.certificate, certificate: new x509.X509Certificate(row!.certificate), key: await pemToKey(unseal(row!.privateKey)) }
}
