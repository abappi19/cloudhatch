import { t } from 'elysia'

/** A resource name: lowercase letters, digits and dashes, starting with a letter. VPC names become DNS labels. */
export const Name = t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$', description: 'Lowercase letters, digits and dashes, starting with a letter' })

export const Rule = t.Object({
  protocol: t.Union([t.Literal('tcp'), t.Literal('udp'), t.Literal('icmp'), t.Literal('all')]),
  ports: t.Optional(t.String({ description: 'One port (443) or a range (8000-8100), tcp and udp only' })),
  cidrBlock: t.String({ description: 'Where ingress comes from or egress goes: an address or CIDR block, 0.0.0.0/0 for anywhere' }),
  description: t.Optional(t.String()),
})
