import { t } from 'elysia'

const Document = t.String({ pattern: '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$', maxLength: 255 })

/** What a site serves and how it caches, as a create or an update takes them. */
export const SiteSettings = {
  prefix: t.Optional(
    t.String({
      pattern: '^([A-Za-z0-9._-]+/)*$',
      maxLength: 512,
      description: 'Serve the objects under this prefix, such as `site/`; empty for the whole bucket',
    }),
  ),
  indexDocument: t.Optional(t.String({ ...Document, description: 'Served for a path ending in /; index.html unless set' })),
  errorDocument: t.Optional(t.Nullable(t.String({ ...Document, description: 'Where a missing object sends the browser, such as 404.html' }))),
  spa: t.Optional(t.Boolean({ description: 'Serve the index document for paths without a file extension, for a single-page app' })),
  cacheMb: t.Optional(t.Integer({ minimum: 1, maximum: 4095, description: 'The cache size on each edge node, in MB' })),
  cacheTtlSeconds: t.Optional(
    t.Integer({ minimum: 0, maximum: 31_536_000, description: "How long a response stays cached, when its Cache-Control doesn't say less" }),
  ),
}

export const Hostname = t.String({
  pattern: '^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$',
  description: 'A domain name, such as www.example.com',
})
