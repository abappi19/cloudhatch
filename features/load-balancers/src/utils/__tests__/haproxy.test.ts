import { expect, test } from 'vitest'
import { renderHaproxy } from '../haproxy.util'

test('renders frontends per listener, backends per group in use, and certificate files', () => {
  const { config, certificates } = renderHaproxy(
    [
      {
        id: 'lb-1',
        address: '192.0.2.10',
        listeners: [
          { protocol: 'https', port: 443, targetGroupId: 'tg-web', rules: [{ host: 'api.example.com', pathPrefix: '/v1', targetGroupId: 'tg-api' }] },
          { protocol: 'http', port: 80, targetGroupId: 'tg-web' },
        ],
        certificates: { 443: 'PEM' },
      },
      { id: 'lb-2', address: '192.0.2.11', listeners: [{ protocol: 'tcp', port: 5432, targetGroupId: 'tg-db' }], certificates: {} },
    ],
    [
      { id: 'tg-web', protocol: 'http', port: 8080, healthCheck: { path: '/health' }, targets: [{ address: '10.0.1.5' }, { address: '10.0.1.6', port: 9090 }] },
      { id: 'tg-api', protocol: 'http', port: 3000, healthCheck: { intervalSeconds: 5 }, targets: [] },
      { id: 'tg-db', protocol: 'tcp', port: 5432, healthCheck: {}, targets: [{ address: '10.0.2.5' }] },
      { id: 'tg-unused', protocol: 'tcp', port: 1, healthCheck: {}, targets: [] },
    ],
  )
  expect(certificates).toEqual({ 'lb-1-443.pem': 'PEM' })
  expect(config).toContain(`frontend lb-1-443
  bind 192.0.2.10:443 ssl crt /etc/cloudhatch/haproxy/certs/lb-1-443.pem
  mode http
  option forwardfor
  use_backend tg-api if { hdr(host),field(1,:) -i api.example.com } { path_beg /v1 }
  default_backend tg-web
`)
  expect(config).toContain('frontend lb-1-80\n  bind 192.0.2.10:80\n  mode http')
  expect(config).toContain('frontend lb-2-5432\n  bind 192.0.2.11:5432\n  mode tcp\n  default_backend tg-db\n')
  expect(config).toContain(`backend tg-web
  mode http
  balance roundrobin
  option httpchk
  http-check send meth GET uri /health ver HTTP/1.1 hdr host localhost
  server t0 10.0.1.5:8080 check inter 10s
  server t1 10.0.1.6:9090 check inter 10s
`)
  expect(config).toContain(
    'backend tg-api\n  mode http\n  balance roundrobin\n  option httpchk\n  http-check send meth GET uri / ver HTTP/1.1 hdr host localhost\n',
  )
  expect(config).toContain('backend tg-db\n  mode tcp\n  balance roundrobin\n  server t0 10.0.2.5:5432 check inter 10s\n')
  expect(config).not.toContain('tg-unused')
})
