/**
 * Where the edge nodes' HAProxy serves the sites: plain HTTP (redirected once a site has a certificate), and
 * HTTPS on loopback, behind the edge's port 443, which passes on every name but the console's with the PROXY
 * protocol (features/load-balancers).
 */
export const SITES_HTTP_PORT = 80
export const SITES_HTTPS_BIND = '127.0.0.1:9446'

/** The TXT record that proves a hostname is the project's: at `_cloudhatch-verify.<hostname>`, with this value. */
export const verifyRecord = (hostname: string, token: string) => ({ name: `_cloudhatch-verify.${hostname}`, value: `cloudhatch-site-verification=${token}` })

/** Renew a site's certificate when it has fewer days than this left. */
export const RENEW_DAYS = 30
