import { DKIM_SELECTOR, VERIFY_PREFIX } from '../consts/email.const'

export type DnsRecord = { name: string; type: 'TXT'; value: string; purpose: string; required: boolean }

/**
 * The DNS records a sending domain needs (verification and DKIM) and the ones it should have (SPF and
 * DMARC). Names are full names, without the trailing dot.
 */
export const domainRecords = (domain: { name: string; verificationToken: string; dkimSelector?: string; dkimPublicKey: string }): DnsRecord[] => [
  { name: `${VERIFY_PREFIX}.${domain.name}`, type: 'TXT', value: domain.verificationToken, purpose: 'Proves the project owns the domain', required: true },
  {
    name: `${domain.dkimSelector ?? DKIM_SELECTOR}._domainkey.${domain.name}`,
    type: 'TXT',
    value: `v=DKIM1; k=rsa; p=${domain.dkimPublicKey}`,
    purpose: 'Lets receivers check the DKIM signature on every message',
    required: true,
  },
  {
    name: domain.name,
    type: 'TXT',
    value: 'v=spf1 a mx ~all',
    purpose: "SPF: the servers allowed to send for the domain. Add your relay's include: (or the node's ip4:) to it, and merge it with any SPF record you have",
    required: false,
  },
  {
    name: `_dmarc.${domain.name}`,
    type: 'TXT',
    value: `v=DMARC1; p=none; rua=mailto:postmaster@${domain.name}`,
    purpose: 'DMARC: what receivers do with mail that fails SPF and DKIM. Start with p=none, then tighten it',
    required: false,
  },
]
