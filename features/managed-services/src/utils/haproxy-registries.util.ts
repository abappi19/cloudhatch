import { HAPROXY_CERT_DIR } from '@cloudhatch/protocol/haproxy'

/** Where the edge serves the registries over HTTPS: on loopback, behind port 443, which passes their names on with the PROXY protocol. */
export const REGISTRY_HTTPS_BIND = '127.0.0.1:9447'

/** A published registry: its hostname, its certificate PEM (certificate, chain and key) and where Zot answers. */
export type HaproxyRegistry = { id: string; hostname: string; certificate: string; upstream: string }

/**
 * The registries' part of the edge's HAProxy config: one HTTPS frontend that picks the registry by its
 * hostname, and a backend per registry. Pushes stream through unbuffered. Hostnames were checked by the
 * API's schema, so nothing here escapes.
 */
export function renderRegistries(registries: HaproxyRegistry[]) {
  const certificates: Record<string, string> = {}
  if (!registries.length) return { config: '', certificates, hostnames: [] as string[] }
  for (const r of registries) certificates[`registry-${r.id.slice('ms-'.length)}.pem`] = r.certificate
  const crts = Object.keys(certificates).map((file) => `crt ${HAPROXY_CERT_DIR}/${file}`)
  const sections = [
    [
      'frontend registries-https',
      `  bind ${REGISTRY_HTTPS_BIND} accept-proxy ssl ${crts.join(' ')}`,
      '  mode http',
      ...registries.map((r) => `  use_backend ${r.id} if { ssl_fc_sni -i ${r.hostname} }`),
    ].join('\n'),
    ...registries.map((r) => [`backend ${r.id}`, '  mode http', '  timeout server 10m', `  server zot ${r.upstream}`].join('\n')),
  ]
  return { config: sections.join('\n\n') + '\n', certificates, hostnames: registries.map((r) => r.hostname) }
}
