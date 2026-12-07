import { z } from 'zod'

const DOCUMENT = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/

/** What a site serves and how it caches; the create wizard and the settings form share it. */
export const siteSettingsSchema = z.object({
  prefix: z.string().regex(/^([A-Za-z0-9._-]+\/)*$/, 'A folder ending in /, such as site/, or empty for the whole bucket.'),
  indexDocument: z.string().regex(DOCUMENT, 'A file name such as index.html.'),
  errorDocument: z.string().regex(/^([A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*)?$/, 'A file name such as 404.html, or empty.'),
  spa: z.boolean(),
  cacheMb: z.number({ error: 'Enter MB.' }).int().min(1).max(4095),
  cacheTtlSeconds: z.number({ error: 'Enter seconds.' }).int().min(0).max(31_536_000),
})

export const createSiteSchema = siteSettingsSchema.extend({
  hostname: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'Use a domain name such as www.example.org.'),
  bucketId: z.string().min(1, 'Pick a public bucket.'),
})

export type SiteSettingsValues = z.infer<typeof siteSettingsSchema>
export type CreateSiteValues = z.infer<typeof createSiteSchema>
