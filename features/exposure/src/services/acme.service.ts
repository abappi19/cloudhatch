import acme from 'acme-client'
import { seal, unseal } from '@cloudhatch/feature-iam'
import { ACME_DIRECTORY } from '../consts/exposure.const'
import { consoleDomain, getExposure, saveExposure } from './settings.service'

/**
 * HTTP-01 challenges in progress, for every name being issued: token → key authorization. Answered at
 * /.well-known/acme-challenge/<token> on port 80 (httpApp) and on the API's own port, where the edge
 * nodes' HAProxy forwards the path, whatever the Host.
 */
export const challenges = new Map<string, string>()

// The one ACME account, for every name: its key is made on first use and kept sealed in the exposure row.
async function accountKey() {
  const settings = await getExposure()
  if (settings?.accountKey) return unseal(settings.accountKey)
  const key = (await acme.crypto.createPrivateEcdsaKey()).toString()
  await saveExposure({ accountKey: seal(key) })
  return key
}

/**
 * Gets a certificate for `hostname` from an ACME CA (Let's Encrypt by default) through the HTTP-01
 * challenge. `privateKey` comes back sealed (feature-iam's `seal`): store it as it is and `unseal` it only
 * to serve TLS.
 */
export async function issueCertificate(hostname: string, directoryUrl = ACME_DIRECTORY) {
  const client = new acme.Client({ directoryUrl, accountKey: await accountKey() })
  const [key, csr] = await acme.crypto.createCsr({ commonName: hostname })
  const certificate = await client.auto({
    csr,
    email: (await getExposure())?.email ?? undefined,
    termsOfServiceAgreed: true,
    challengePriority: ['http-01'],
    // The CA checks the challenge; checking it from here first fails behind NAT without hairpin routing.
    skipChallengeVerification: true,
    challengeCreateFn: async (_authz, challenge, keyAuthorization) => {
      challenges.set(challenge.token, keyAuthorization)
    },
    challengeRemoveFn: async (_authz, challenge) => {
      challenges.delete(challenge.token)
    },
  })
  return { certificate, privateKey: seal(key.toString()), expiresAt: acme.crypto.readCertificateInfo(certificate).notAfter }
}

/** Gets a certificate for the console's domain and saves it in the exposure row. */
export async function issueConsoleCertificate(directoryUrl = ACME_DIRECTORY) {
  const domain = await consoleDomain()
  if (!domain) throw new Error('Set the domain (or CLOUDHATCH_PUBLIC_URL) before asking for a certificate.')
  const issued = await issueCertificate(domain, directoryUrl)
  await saveExposure({ certificate: issued.certificate, privateKey: issued.privateKey, certificateExpiresAt: issued.expiresAt })
  return issued.expiresAt
}

/** The certificate and key for the HTTPS listener (Bun's `tls` option), or undefined before one is issued. */
export async function tlsCertificate() {
  const settings = await getExposure()
  if (!settings?.certificate || !settings.privateKey) return undefined
  return { cert: settings.certificate, key: unseal(settings.privateKey) }
}
