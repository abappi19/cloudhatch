import { t } from 'elysia'

const Method = t.Union([t.Literal('GET'), t.Literal('PUT'), t.Literal('POST'), t.Literal('DELETE'), t.Literal('HEAD')])

/** The bucket settings a create or an update takes. */
export const BucketSettings = {
  public: t.Optional(t.Boolean({ description: 'Anyone may read its objects (not list them)' })),
  cors: t.Optional(
    t.Array(
      t.Object({
        allowedOrigins: t.Array(t.String(), { minItems: 1, description: 'Origins such as https://example.com, or *' }),
        allowedMethods: t.Array(Method, { minItems: 1 }),
        allowedHeaders: t.Optional(t.Array(t.String())),
        maxAgeSeconds: t.Optional(t.Integer({ minimum: 0 })),
      }),
      { maxItems: 100, description: 'CORS rules for browsers calling the S3 endpoint' },
    ),
  ),
  expireDays: t.Optional(t.Nullable(t.Integer({ minimum: 1, maximum: 36500, description: 'Delete objects this many days after they were written' }))),
}
