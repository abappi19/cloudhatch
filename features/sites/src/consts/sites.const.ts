/** Where the edge nodes' HAProxy serves the sites: plain HTTP (redirected once a site has a certificate) and HTTPS. */
export const SITES_HTTP_PORT = 80
export const SITES_HTTPS_PORT = 443

/** The TXT record that proves a hostname is the project's: at `_cloudhatch-verify.<hostname>`, with this value. */
export const verifyRecord = (hostname: string, token: string) => ({ name: `_cloudhatch-verify.${hostname}`, value: `cloudhatch-site-verification=${token}` })

/** Renew a site's certificate when it has fewer days than this left. */
export const RENEW_DAYS = 30
