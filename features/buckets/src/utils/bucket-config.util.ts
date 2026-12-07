import type { CorsRule } from '../db/buckets.schema'

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const tags = (name: string, values: string[] = []) => values.map((v) => `<${name}>${escape(v)}</${name}>`).join('')

/** The S3 CORS configuration for `rules`. */
export const corsXml = (rules: CorsRule[]) =>
  `<CORSConfiguration>${rules
    .map(
      (r) =>
        `<CORSRule>${tags('AllowedOrigin', r.allowedOrigins)}${tags('AllowedMethod', r.allowedMethods)}${tags('AllowedHeader', r.allowedHeaders)}${
          r.maxAgeSeconds === undefined ? '' : `<MaxAgeSeconds>${r.maxAgeSeconds}</MaxAgeSeconds>`
        }</CORSRule>`,
    )
    .join('')}</CORSConfiguration>`

/** The S3 lifecycle configuration that deletes every object `days` days after it was written. */
export const expiryXml = (days: number) =>
  `<LifecycleConfiguration><Rule><ID>expire</ID><Filter><Prefix></Prefix></Filter><Status>Enabled</Status><Expiration><Days>${days}</Days></Expiration></Rule></LifecycleConfiguration>`

/** The bucket policy that lets anyone read the bucket's objects (not list them). */
export const publicReadPolicy = (bucket: string) =>
  JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: '*', Action: ['s3:GetObject'], Resource: [`arn:aws:s3:::${bucket}/*`] }] })

/** What an access key's grants let it do on the object store: S3 actions scoped to each bucket. */
export const identityActions = (grants: { bucket: string; access: 'read' | 'read-write' }[]) =>
  grants.flatMap(({ bucket, access }) => [`Read:${bucket}`, `List:${bucket}`, ...(access === 'read-write' ? [`Write:${bucket}`] : [])])
