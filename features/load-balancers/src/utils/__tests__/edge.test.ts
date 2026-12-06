import { expect, test } from 'vitest'
import { renderEdge } from '../edge.util'

const ports = { console: '127.0.0.1:9443', acme: '127.0.0.1:9080' }

test('nothing on 80 or 443 without a console domain or sites with certificates', () => {
  expect(renderEdge({ ...ports, sitesHttp: true, passthrough: [] })).toBe('')
})

test('the console passes through by SNI, other names go to the sites, and port 80 answers ACME', () => {
  const config = renderEdge({
    ...ports,
    consoleDomain: 'cloud.example.com',
    sitesHttp: false,
    passthrough: [
      { name: 'registries', bind: '127.0.0.1:9447', hostnames: ['registry.example.com'] },
      { name: 'sites', bind: '127.0.0.1:9446' },
    ],
  })
  expect(config).toContain(
    'frontend edge-https\n  bind :443\n  mode tcp\n  tcp-request inspect-delay 5s\n  tcp-request content accept if { req.ssl_hello_type 1 }\n  use_backend cloudhatch-console if { req.ssl_sni -i cloud.example.com }\n  use_backend edge-registries if { req.ssl_sni -i registry.example.com }\n  default_backend edge-sites\n',
  )
  expect(config).toContain('backend cloudhatch-console\n  mode tcp\n  server control 127.0.0.1:9443\n')
  expect(config).toContain('backend edge-sites\n  mode tcp\n  server sites 127.0.0.1:9446 send-proxy-v2\n')
  expect(config).toContain('backend edge-registries\n  mode tcp\n  server registries 127.0.0.1:9447 send-proxy-v2\n')
  expect(config).toContain('frontend edge-http\n  bind :80\n  mode http\n')
  expect(config).toContain('use_backend cloudhatch-acme if { path_beg /.well-known/acme-challenge/ }')
  expect(config).toContain('backend cloudhatch-acme\n  mode http\n  server control 127.0.0.1:9080\n')
})

test('with sites, their port-80 frontend is the only one, so the edge adds none', () => {
  const config = renderEdge({ ...ports, consoleDomain: 'cloud.example.com', sitesHttp: true, passthrough: [] })
  expect(config).not.toContain('frontend edge-http\n')
  expect(config).not.toContain('edge-sites')
  expect(config).toContain('use_backend cloudhatch-console')
})
