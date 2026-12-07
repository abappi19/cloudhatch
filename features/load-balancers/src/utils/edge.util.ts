/**
 * An HTTPS frontend behind the edge's port 443, which takes the connection still encrypted with the PROXY
 * protocol: for `hostnames` (by SNI), or for every other name when it lists none (the sites).
 */
export type Passthrough = { name: string; bind: string; hostnames?: string[] }

/**
 * What the edge renders on ports 80 and 443 besides the load balancers. `console` is the control plane's
 * HTTPS port and `acme` its HTTP port (CLOUDHATCH_HTTPS_PORT, CLOUDHATCH_HTTP_PORT), and `sitesHttp` whether
 * the sites' config has its own port-80 frontend.
 */
export type EdgeOptions = { consoleDomain?: string; console: string; acme: string; sitesHttp: boolean; passthrough: Passthrough[] }

const ACME = '{ path_beg /.well-known/acme-challenge/ }'

/**
 * The edge's own frontends. Port 443 is TCP: the console's name (by SNI) passes through, still encrypted, to
 * the control plane, each passthrough's names to its frontend, and every other name to the one without names.
 * Port 80 sends ACME challenges to the control plane and the console to HTTPS; when sites exist, their
 * port-80 frontend does the ACME part for every name.
 */
export function renderEdge({ consoleDomain, console, acme, sitesHttp, passthrough }: EdgeOptions) {
  const sections: string[] = []
  if (consoleDomain && !sitesHttp) {
    sections.push(
      `frontend edge-http\n  bind :80\n  mode http\n  http-request redirect scheme https code 301 if { hdr(host),field(1,:) -i ${consoleDomain} } !${ACME}\n  use_backend cloudhatch-acme if ${ACME}\n`,
      `backend cloudhatch-acme\n  mode http\n  server control ${acme}\n`,
    )
  }
  const named = passthrough.filter((p) => p.hostnames?.length)
  const fallback = passthrough.find((p) => !p.hostnames)
  if (!consoleDomain && !named.length && !fallback) return sections.join('\n')
  const https = [
    'frontend edge-https',
    '  bind :443',
    '  mode tcp',
    '  tcp-request inspect-delay 5s',
    '  tcp-request content accept if { req.ssl_hello_type 1 }',
  ]
  if (consoleDomain) https.push(`  use_backend cloudhatch-console if { req.ssl_sni -i ${consoleDomain} }`)
  for (const p of named) https.push(`  use_backend edge-${p.name} if { req.ssl_sni -i ${p.hostnames!.join(' ')} }`)
  if (fallback) https.push(`  default_backend edge-${fallback.name}`)
  sections.push(https.join('\n') + '\n')
  if (consoleDomain) sections.push(`backend cloudhatch-console\n  mode tcp\n  server control ${console}\n`)
  for (const p of [...named, ...(fallback ? [fallback] : [])]) sections.push(`backend edge-${p.name}\n  mode tcp\n  server ${p.name} ${p.bind} send-proxy-v2\n`)
  return sections.join('\n')
}
