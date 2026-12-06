/**
 * What the edge renders on ports 80 and 443 besides the load balancers. `console` is the control plane's
 * HTTPS port and `acme` its HTTP port (CLOUDHATCH_HTTPS_PORT, CLOUDHATCH_HTTP_PORT), `sitesHttp` whether the
 * sites' config has its own port-80 frontend, and `sitesHttps` where the sites' HTTPS frontend listens.
 */
export type EdgeOptions = { consoleDomain?: string; console: string; acme: string; sitesHttp: boolean; sitesHttps?: string }

const ACME = '{ path_beg /.well-known/acme-challenge/ }'

/**
 * The edge's own frontends. Port 443 is TCP: the console's name (by SNI) passes through, still encrypted, to
 * the control plane, and every other name goes to the sites' HTTPS frontend with the PROXY protocol. Port 80
 * sends ACME challenges to the control plane and the console to HTTPS; when sites exist, their port-80
 * frontend does the ACME part for every name.
 */
export function renderEdge({ consoleDomain, console, acme, sitesHttp, sitesHttps }: EdgeOptions) {
  const sections: string[] = []
  if (consoleDomain && !sitesHttp) {
    sections.push(
      `frontend edge-http\n  bind :80\n  mode http\n  http-request redirect scheme https code 301 if { hdr(host),field(1,:) -i ${consoleDomain} } !${ACME}\n  use_backend cloudhatch-acme if ${ACME}\n`,
      `backend cloudhatch-acme\n  mode http\n  server control ${acme}\n`,
    )
  }
  if (consoleDomain || sitesHttps) {
    const https = [
      'frontend edge-https',
      '  bind :443',
      '  mode tcp',
      '  tcp-request inspect-delay 5s',
      '  tcp-request content accept if { req.ssl_hello_type 1 }',
    ]
    if (consoleDomain) https.push(`  use_backend cloudhatch-console if { req.ssl_sni -i ${consoleDomain} }`)
    if (sitesHttps) https.push('  default_backend edge-sites')
    sections.push(https.join('\n') + '\n')
    if (consoleDomain) sections.push(`backend cloudhatch-console\n  mode tcp\n  server control ${console}\n`)
    if (sitesHttps) sections.push(`backend edge-sites\n  mode tcp\n  server sites ${sitesHttps} send-proxy-v2\n`)
  }
  return sections.join('\n')
}
