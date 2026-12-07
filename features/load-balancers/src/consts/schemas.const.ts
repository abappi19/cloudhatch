import { t } from 'elysia'

// These values end up in the HAProxy config, so the patterns keep out spaces, newlines and braces.
const TargetGroupId = t.String({ pattern: '^tg-[0-9a-f]{17}$' })
const path = (description: string) => t.String({ pattern: "^/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$", description })
export const Port = t.Integer({ minimum: 1, maximum: 65535 })

export const Listener = t.Object({
  protocol: t.Union([t.Literal('tcp'), t.Literal('http'), t.Literal('https')]),
  port: Port,
  targetGroupId: TargetGroupId,
  rules: t.Optional(
    t.Array(
      t.Object({
        host: t.Optional(t.String({ pattern: '^[A-Za-z0-9*.-]+$', description: 'Requests for this host name' })),
        pathPrefix: t.Optional(path('Requests whose path starts with this')),
        targetGroupId: TargetGroupId,
      }),
      { description: 'Checked in order before the default target group (http and https only)' },
    ),
  ),
  certificate: t.Optional(t.String({ description: 'https only: the certificate, its chain and its private key as one PEM' })),
})

export const Target = t.Object({ address: t.String({ description: 'An address in the VPC' }), port: t.Optional(Port), instanceId: t.Optional(t.String()) })

export const HealthCheck = t.Object({
  path: t.Optional(path('http groups: the path to GET (default /)')),
  intervalSeconds: t.Optional(t.Integer({ minimum: 1, maximum: 300, description: 'Default 10' })),
})
