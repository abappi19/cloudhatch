import { eq, isNotNull, ne, and } from 'drizzle-orm'
import { env } from '@cloudhatch/core/consts/env'
import { db } from '@cloudhatch/db'
import { buckets } from '@cloudhatch/feature-buckets'
import { unseal } from '@cloudhatch/feature-iam'
import { sites } from '../db/sites.schema'
import { renderSites } from '../utils/haproxy-sites.util'

/**
 * The sites' part of the edge nodes' HAProxy config, from every verified site that isn't being deleted:
 * what features/load-balancers adds to its own when it writes the config.
 * ponytail: the object store and the control plane are reached on this machine's addresses, which is right
 * on one node; use the storage node's and the control plane's private addresses once they are apart.
 */
export async function sitesHaproxy() {
  const rows = await db
    .select({ site: sites, bucket: buckets.name })
    .from(sites)
    .innerJoin(buckets, eq(sites.bucketId, buckets.id))
    .where(and(isNotNull(sites.verifiedAt), ne(sites.status, 'deleting')))
  const host = (url: string) => new URL(url).host
  return renderSites(
    rows.map(({ site, bucket }) => ({
      ...site,
      bucket,
      certificate: site.certificate && site.privateKey ? `${site.certificate}\n${unseal(site.privateKey)}` : undefined,
    })),
    { s3: host(env.CLOUDHATCH_S3_URL), controlPlane: `127.0.0.1:${env.CLOUDHATCH_PORT}` },
  )
}
