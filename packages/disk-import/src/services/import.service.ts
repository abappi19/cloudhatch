import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parseOvf } from '../utils/ovf.util'

export { parseOvf, type Ovf } from '../utils/ovf.util'

export const diskFormats = ['qcow2', 'raw', 'vmdk', 'ova'] as const
export type DiskFormat = (typeof diskFormats)[number]

/** Runs a command and returns its output, or throws with what it printed on failure. */
export type Run = (cmd: string[]) => Promise<string>

const run: Run = async (cmd) => {
  if (!Bun.which(cmd[0]!)) throw new Error(`${cmd[0]} is not installed on this node.`)
  const proc = Bun.spawn(cmd, { stdout: 'pipe', stderr: 'pipe' })
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
  if (code !== 0) throw new Error(`${cmd[0]} failed: ${err.trim() || out.trim()}`)
  return out
}

async function download(url: string, to: string) {
  const res = await fetch(url, { redirect: 'error' })
  if (!res.ok) throw new Error(`Downloading the disk failed: ${res.status} ${res.statusText}`)
  await Bun.write(to, res)
}

/** Sends a unified image tarball to the Incus on `socket` and waits for it; returns the image's fingerprint. */
async function upload(socket: string, project: string, tarball: string) {
  const call = async (method: string, path: string, body?: Blob) => {
    const answer = (await (await fetch(`http://incus${path}`, { method, unix: socket, body })).json()) as {
      type: string
      error?: string
      metadata: { id: string; status: string; err: string; metadata: { fingerprint?: string } | null }
    }
    if (answer.type === 'error') throw new Error(`Incus refused the image: ${answer.error}`)
    return answer.metadata
  }
  const operation = await call('POST', `/1.0/images?project=${encodeURIComponent(project)}`, Bun.file(tarball))
  const done = await call('GET', `/1.0/operations/${operation.id}/wait?timeout=3600`)
  if (done.status !== 'Success') throw new Error(`Incus couldn't import the image: ${done.err || done.status}`)
  return done.metadata!.fingerprint!
}

const ARCH: Record<string, string> = { x64: 'x86_64', arm64: 'aarch64' }

/**
 * Makes an Incus VM image of the disk at `url` on this node: downloads it, unpacks an OVA and reads its OVF
 * for the CPUs, memory and first disk, converts the disk to QCOW2 with qemu-img, and uploads it with its
 * metadata to the node's Incus in `project`. Returns the image's fingerprint, its disk size, and what the
 * OVF asked for. Works in a folder of its own under `workDir`, removed after.
 *
 * ponytail: an OVA's other disks are left out; import them as volumes once someone needs it.
 */
export async function importDisk(
  { url, format, name, socket, project }: { url: string; format: DiskFormat; name: string; socket: string; project: string },
  { exec = run, fetchTo = download, workDir = '/var/tmp' }: { exec?: Run; fetchTo?: (url: string, to: string) => Promise<void>; workDir?: string } = {},
) {
  const dir = mkdtempSync(join(workDir, 'cloudhatch-import-'))
  try {
    const source = join(dir, 'source')
    await fetchTo(url, source)
    let disk = source
    let diskFormat: string = format
    let shape: { cpus?: number; memoryMb?: number } = {}
    if (format === 'ova') {
      await exec(['tar', '-xf', source, '-C', dir])
      const descriptor = readdirSync(dir).find((f) => f.endsWith('.ovf'))
      if (!descriptor) throw new Error('The OVA has no .ovf descriptor.')
      const ovf = parseOvf(readFileSync(join(dir, descriptor), 'utf8'))
      if (!ovf.disks[0]) throw new Error('The OVA names no disk.')
      disk = join(dir, basename(ovf.disks[0].file)) // its own folder only, whatever the OVF says
      diskFormat = 'vmdk'
      shape = { cpus: ovf.cpus, memoryMb: ovf.memoryMb }
    }
    const rootfs = join(dir, 'rootfs.img')
    await exec(['qemu-img', 'convert', '-f', diskFormat, '-O', 'qcow2', disk, rootfs])
    const diskGb = Math.ceil(JSON.parse(await exec(['qemu-img', 'info', '--output=json', rootfs]))['virtual-size'] / 2 ** 30)
    const metadata = { architecture: ARCH[process.arch] ?? process.arch, creation_date: Math.floor(Date.now() / 1000), properties: { description: name } }
    writeFileSync(join(dir, 'metadata.yaml'), `${JSON.stringify(metadata, null, 2)}\n`) // JSON is YAML
    const tarball = join(dir, 'image.tar')
    await exec(['tar', '-cf', tarball, '-C', dir, 'metadata.yaml', 'rootfs.img'])
    return { fingerprint: await upload(socket, project, tarball), diskGb, ...shape }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
