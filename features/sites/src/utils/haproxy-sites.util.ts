import { HAPROXY_CERT_DIR } from '@cloudhatch/protocol/haproxy'
import { SITES_HTTPS_BIND, SITES_HTTP_PORT } from '../consts/sites.const'

/** What the renderer needs of a verified site. `certificate` is its PEM (certificate, chain and key), once issued. */
export type HaproxySite = {
  id: string
  hostname: string
  bucket: string
  prefix: string
  indexDocument: string
  errorDocument: string | null
  spa: boolean
  cacheMb: number
  cacheTtlSeconds: number
  cacheGeneration: number
  certificate?: string
}

/** Where the backends are: the object store's S3 endpoint, and the control plane, which answers ACME's HTTP-01 challenges. */
export type SiteUpstreams = { s3: string; controlPlane: string }

const host = (hostnames: string[]) => `{ hdr(host),field(1,:) -i ${hostnames.join(' ')} }`

/**
 * The HAProxy sections that serve the sites: a cache per site, HTTP and HTTPS frontends that pick the site
 * by hostname, and a backend per site that maps a request path onto the bucket's objects (index document
 * for `/…/`, the SPA's index for paths without a file extension, the error document for a missing object),
 * then asks the object store. HAProxy's cache honours Cache-Control. Values were checked by the API's
 * schemas (hostnames, bucket names, prefixes and document names), so nothing here escapes.
 */
export function renderSites(sites: HaproxySite[], upstreams: SiteUpstreams) {
  const certificates: Record<string, string> = {}
  if (!sites.length) return { config: '', certificates }
  const sections: string[] = []
  const secure = sites.filter((s) => s.certificate)
  for (const site of secure) certificates[`site-${site.id.slice('site-'.length)}.pem`] = site.certificate!

  for (const site of sites) sections.push(`cache ${cacheName(site)}\n  total-max-size ${site.cacheMb}\n  max-age ${site.cacheTtlSeconds}\n  process-vary on\n`)

  const http = [`frontend sites-http`, `  bind :${SITES_HTTP_PORT}`, '  mode http']
  // Port 80 is this frontend's alone once sites exist, so every name but the sites still without a
  // certificate (the console's too) goes to HTTPS, except ACME challenges.
  const plain = sites.filter((s) => !s.certificate)
  http.push(
    `  http-request redirect scheme https code 301 if !{ path_beg /.well-known/acme-challenge/ }${plain.length ? ` !${host(plain.map((s) => s.hostname))}` : ''}`,
  )
  http.push('  use_backend cloudhatch-acme if { path_beg /.well-known/acme-challenge/ }')
  for (const site of plain) http.push(`  use_backend ${site.id} if ${host([site.hostname])}`)
  sections.push(http.join('\n') + '\n')

  if (secure.length) {
    const crts = Object.keys(certificates).map((file) => `crt ${HAPROXY_CERT_DIR}/${file}`)
    const https = [`frontend sites-https`, `  bind ${SITES_HTTPS_BIND} accept-proxy ssl ${crts.join(' ')}`, '  mode http']
    for (const site of secure) https.push(`  use_backend ${site.id} if ${host([site.hostname])}`)
    sections.push(https.join('\n') + '\n')
  }

  sections.push(`backend cloudhatch-acme\n  mode http\n  server control ${upstreams.controlPlane}\n`)
  const [s3Host] = upstreams.s3.split(':')
  for (const site of sites) {
    const root = `/${site.bucket}${site.prefix ? `/${site.prefix.replace(/^\/+|\/+$/g, '')}` : ''}`
    const lines = [
      `backend ${site.id}`,
      '  mode http',
      '  http-request del-header authorization',
      '  http-request del-header cookie',
      // The object store answers `Vary: Origin`, which HAProxy's cache won't store; a site's objects are the
      // same for every origin, so the origin goes and the Vary with it.
      '  http-request del-header origin',
      ...(site.errorDocument ? [`  http-request set-var(txn.error_page) bool(true) if { path /${site.errorDocument} }`] : []),
      `  http-request set-path %[path]${site.indexDocument} if { path_end / }`,
      ...(site.spa ? [`  http-request set-path /${site.indexDocument} if { path_reg ^.*/[^./]+$ }`] : []),
      `  http-request set-path ${root}%[path]`,
      `  http-request set-header host ${s3Host}`,
      `  http-request cache-use ${cacheName(site)}`,
      '  http-response del-header vary',
      `  http-response cache-store ${cacheName(site)}`,
      ...(site.errorDocument
        ? [`  http-response redirect location /${site.errorDocument} code 302 if { status 403 404 } !{ var(txn.error_page) -m bool }`]
        : []),
      `  server s3 ${upstreams.s3}`,
    ]
    sections.push(lines.join('\n') + '\n')
  }
  return { config: sections.join('\n'), certificates }
}

/** The site's cache: a new generation is an empty cache, which is how a purge works. */
const cacheName = (site: HaproxySite) => `${site.id}-g${site.cacheGeneration}`
