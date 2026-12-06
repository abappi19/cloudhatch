// Importing a VM disk on a node, over the same `call` frames as Incus calls, answered by the agent itself.
// `PUT /cloudhatch/image-import` with an ImageImport starts it (again with the same `id` is a no-op), and
// `GET /cloudhatch/image-import/<id>` says how it goes. The node downloads and converts the disk itself, so
// gigabytes never cross the control plane's websocket. An older agent answers 403, as for any path outside /1.0.

export const IMAGE_IMPORT_PATH = '/cloudhatch/image-import'

export const diskFormats = ['qcow2', 'raw', 'vmdk', 'ova'] as const

/** `id`: the control plane's image ID. `url`: where the node downloads the disk. `project`: the Incus project. */
export type ImageImport = { id: string; url: string; format: (typeof diskFormats)[number]; name: string; project: string }

export type ImageImportStatus =
  | { state: 'running' }
  | { state: 'done'; fingerprint: string; diskGb: number; cpus?: number; memoryMb?: number }
  | { state: 'failed'; error: string }

/** Whether a PUT body is an ImageImport: an http(s) URL and IDs that can't carry anything into a path or command. */
export function isImageImport(body: unknown): body is ImageImport {
  const { id, url, format, name, project } = (body ?? {}) as Partial<ImageImport>
  const safe = (s: unknown) => typeof s === 'string' && /^[\w-]{1,64}$/.test(s)
  return (
    safe(id) &&
    safe(project) &&
    typeof name === 'string' &&
    name.length <= 255 &&
    diskFormats.includes(format as ImageImport['format']) &&
    typeof url === 'string' &&
    /^https?:\/\//.test(url)
  )
}
