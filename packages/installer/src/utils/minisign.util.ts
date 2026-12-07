/**
 * Checks a minisign signature (`<file>.minisig`) of `content` against a minisign public key, the same check
 * `minisign -V` makes: the key ID matches, the Ed25519 signature over the file (or over its BLAKE2b-512, for
 * the prehashed `ED` kind), and the global signature over the signature and its trusted comment.
 */
export async function minisignVerifies(content: Uint8Array<ArrayBuffer>, signature: string, publicKey: string) {
  const key = Buffer.from(publicKey.trim(), 'base64')
  const lines = signature.trim().split('\n')
  if (key.length !== 42 || lines.length < 4 || !lines[2]!.startsWith('trusted comment: ')) return false
  const sig = Buffer.from(lines[1]!, 'base64')
  const global = Buffer.from(lines[3]!, 'base64')
  const kind = sig.subarray(0, 2).toString()
  if (sig.length !== 74 || (kind !== 'Ed' && kind !== 'ED') || !sig.subarray(2, 10).equals(key.subarray(2, 10))) return false
  const ed25519 = await crypto.subtle.importKey('raw', key.subarray(10), { name: 'Ed25519' }, false, ['verify'])
  const signed = kind === 'ED' ? new Uint8Array(new Bun.CryptoHasher('blake2b512').update(content).digest()) : content
  const trusted = Buffer.from(lines[2]!.slice('trusted comment: '.length))
  return (
    (await crypto.subtle.verify('Ed25519', ed25519, sig.subarray(10), signed)) &&
    (await crypto.subtle.verify('Ed25519', ed25519, global, Buffer.concat([sig.subarray(10), trusted])))
  )
}
