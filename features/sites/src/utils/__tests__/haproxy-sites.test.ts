import { expect, test } from 'vitest'
import { type HaproxySite, renderSites } from '../haproxy-sites.util'

const site = (over: Partial<HaproxySite> = {}): HaproxySite => ({
  id: 'site-0123456789abcdef0',
  hostname: 'www.example.com',
  bucket: 'assets',
  prefix: 'web/',
  indexDocument: 'index.html',
  errorDocument: null,
  spa: false,
  cacheMb: 64,
  cacheTtlSeconds: 300,
  cacheGeneration: 0,
  ...over,
})
const upstreams = { s3: '127.0.0.1:8333', controlPlane: '127.0.0.1:8080' }

test('renders nothing without sites', () => {
  expect(renderSites([], upstreams)).toEqual({ config: '', certificates: {} })
})

test('serves a site over HTTP from its bucket prefix, with its cache, until it has a certificate', () => {
  const { config, certificates } = renderSites([site()], upstreams)
  expect(certificates).toEqual({})
  expect(config).toContain('cache site-0123456789abcdef0-g0\n  total-max-size 64\n  max-age 300\n')
  expect(config).toContain('frontend sites-http\n  bind :80\n  mode http\n')
  expect(config).toContain('  use_backend cloudhatch-acme if { path_beg /.well-known/acme-challenge/ }\n')
  expect(config).toContain('  use_backend site-0123456789abcdef0 if { hdr(host),field(1,:) -i www.example.com }')
  expect(config).not.toContain('frontend sites-https')
  expect(config).toContain('backend cloudhatch-acme\n  mode http\n  server control 127.0.0.1:8080\n')
  expect(config).toContain(
    [
      'backend site-0123456789abcdef0',
      '  mode http',
      '  http-request del-header authorization',
      '  http-request del-header cookie',
      '  http-request del-header origin',
      '  http-request set-path %[path]index.html if { path_end / }',
      '  http-request set-path /assets/web%[path]',
      '  http-request set-header host 127.0.0.1',
      '  http-request cache-use site-0123456789abcdef0-g0',
      '  http-response del-header vary',
      '  http-response cache-store site-0123456789abcdef0-g0',
      '  server s3 127.0.0.1:8333',
    ].join('\n'),
  )
})

test('with a certificate, redirects HTTP to HTTPS and serves HTTPS with it', () => {
  const { config, certificates } = renderSites([site({ certificate: 'PEM' }), site({ id: 'site-fedcba98765432100', hostname: 'new.example.org' })], upstreams)
  expect(certificates).toEqual({ 'site-0123456789abcdef0.pem': 'PEM' })
  // Every other name, the console's too, goes to HTTPS; the site without a certificate stays on HTTP.
  expect(config).toContain(
    '  http-request redirect scheme https code 301 if !{ path_beg /.well-known/acme-challenge/ } !{ hdr(host),field(1,:) -i new.example.org }',
  )
  expect(config).toContain('  use_backend site-fedcba98765432100 if { hdr(host),field(1,:) -i new.example.org }') // no certificate yet: HTTP
  expect(config).toContain(
    'frontend sites-https\n  bind 127.0.0.1:9446 accept-proxy ssl crt /etc/cloudhatch/haproxy/certs/site-0123456789abcdef0.pem\n  mode http\n',
  )
})

test('an SPA gets its index for paths without an extension, and a missing object goes to the error document', () => {
  const { config } = renderSites([site({ prefix: '', spa: true, errorDocument: '404.html' })], upstreams)
  expect(config).toContain('  http-request set-var(txn.error_page) bool(true) if { path /404.html }')
  expect(config).toContain('  http-request set-path /index.html if { path_reg ^.*/[^./]+$ }')
  expect(config).toContain('  http-request set-path /assets%[path]')
  expect(config).toContain('  http-response redirect location /404.html code 302 if { status 403 404 } !{ var(txn.error_page) -m bool }')
})

test('a purge moves the site to a new, empty cache', () => {
  const { config } = renderSites([site({ cacheGeneration: 3 })], upstreams)
  expect(config).toContain('cache site-0123456789abcdef0-g3')
  expect(config).toContain('  http-request cache-use site-0123456789abcdef0-g3')
  expect(config).not.toContain('-g0')
})
