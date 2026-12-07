import { createHash, createHmac } from 'node:crypto'

// AWS Signature Version 4, header form (`Authorization: AWS4-HMAC-SHA256 …`), as the AWS SDKs and CLI sign
// a request for a service other than S3: https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html

export type SigV4Auth = { keyId: string; date: string; region: string; service: string; signedHeaders: string[]; signature: string }

const AUTH =
  /^AWS4-HMAC-SHA256 Credential=([^/,\s]+)\/(\d{8})\/([^/,\s]+)\/([^/,\s]+)\/aws4_request,\s*SignedHeaders=([a-z0-9;-]+),\s*Signature=([0-9a-f]{64})$/

/** The parts of an `Authorization` header, or undefined when it isn't SigV4 or is malformed. */
export const parseSigV4 = (header: string): SigV4Auth | undefined => {
  const m = header.match(AUTH)
  if (!m) return undefined
  return { keyId: m[1]!, date: m[2]!, region: m[3]!, service: m[4]!, signedHeaders: m[5]!.split(';'), signature: m[6]! }
}

export const sha256Hex = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest()

// RFC 3986: encodeURIComponent leaves !'()* alone, SigV4 encodes them.
const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export type SignedRequest = {
  method: string
  /** The path as it arrived, still percent-encoded. */
  path: string
  /** The query string, without the `?`. */
  query: string
  /** The value of a header, by lower-case name. */
  header: (name: string) => string | undefined
  payloadHash: string
  /** `x-amz-date`: `20150830T123600Z`. */
  amzDate: string
}

/** The signature a signer holding `secret` makes for `request` under `auth`'s scope and signed headers. */
export const sigV4Signature = (request: SignedRequest, auth: SigV4Auth, secret: string) => {
  // Each path segment is encoded again, as signers do for every service but S3.
  const path = request.path.split('/').map(encode).join('/')
  const query = [...new URLSearchParams(request.query)]
    .map(([k, v]) => [encode(k), encode(v)] as const)
    .sort(([ak, av], [bk, bv]) => (ak === bk ? (av < bv ? -1 : 1) : ak < bk ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')
  const headers = auth.signedHeaders.map((name) => `${name}:${(request.header(name) ?? '').trim().replace(/\s+/g, ' ')}\n`).join('')
  const canonical = [request.method, path, query, headers, auth.signedHeaders.join(';'), request.payloadHash].join('\n')
  const scope = `${auth.date}/${auth.region}/${auth.service}/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', request.amzDate, scope, sha256Hex(canonical)].join('\n')
  const key = [auth.date, auth.region, auth.service, 'aws4_request'].reduce<string | Buffer>((k, part) => hmac(k, part), `AWS4${secret}`)
  return createHmac('sha256', key).update(toSign).digest('hex')
}
