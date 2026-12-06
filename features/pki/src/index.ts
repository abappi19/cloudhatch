import { loadCa } from './services/ca.service'
export { agentListenerTls, CertificateRefused, isRevoked, issueNodeCertificate, revokeNodeCertificates } from './services/certificates.service'
export { newNodeKey } from './services/keys.service'

/** The internal CA's certificate (PEM): what a join token pins by its fingerprint, and agents trust. */
export const caCertificate = async () => (await loadCa()).pem
