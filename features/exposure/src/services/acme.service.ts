import acme from 'acme-client'
import { seal, unseal } from '@cloudhatch/feature-iam'
import { ACME_DIRECTORY } from '../consts/exposure.const'
import { getExposure, saveExposure } from './settings.service'

/** HTTP-01 challenges in progress: token → key authorization, served at /.well-known/acme-challenge/<token>. */
export const challenges = new Map<string, string>()

/**
 * Gets a certificate for the exposure domain from an ACME CA (Let's Encrypt by default) through the HTTP-01
 * challenge, which the plain-HTTP listener on port 80 answers, and saves it with its key sealed.
 */
export async function issueCertificate(directoryUrl = ACME_DIRECTORY) {
  const settings = await getExposure()
  if (!settings?.domain) throw new Error('Set the domain before asking for a certificate.')
  let accountKey = settings.accountKey ? unseal(settings.accountKey) : undefined
  if (!accountKey) {
    accountKey = (await acme.crypto.createPrivateEcdsaKey()).toString()
    await saveExposure({ accountKey: seal(accountKey) })
  }
  const client = new acme.Client({ directoryUrl, accountKey })
  const [key, csr] = await acme.crypto.createCsr({ commonName: settings.domain })
  const certificate = await client.auto({
    csr,
    email: settings.email ?? undefined,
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
  const { notAfter } = acme.crypto.readCertificateInfo(certificate)
  await saveExposure({ certificate, privateKey: seal(key.toString()), certificateExpiresAt: notAfter })
  return notAfter
}

/** The certificate and key for the HTTPS listener (Bun's `tls` option), or undefined before one is issued. */
export async function tlsCertificate() {
  const settings = await getExposure()
  if (!settings?.certificate || !settings.privateKey) return undefined
  return { cert: settings.certificate, key: unseal(settings.privateKey) }
}
