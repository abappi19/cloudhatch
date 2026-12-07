import { importDisk } from '@cloudhatch/disk-import'
import { type ImageImportStatus, IMAGE_IMPORT_PATH, isImageImport } from '@cloudhatch/protocol/image-import'

const error = (status: number, message: string) => ({ status, body: { type: 'error', error: message, error_code: status } })
const sync = (metadata: ImageImportStatus) => ({ status: 200, body: { type: 'sync', status: 'Success', status_code: 200, metadata } })

// This node's imports, by the control plane's image ID, until the agent restarts; the control plane then
// starts a lost one again.
const imports = new Map<string, ImageImportStatus>()

/**
 * `PUT /cloudhatch/image-import` starts importing a disk into the node's Incus at `socket` (a no-op for an
 * import already known), and `GET …/<id>` answers how it goes.
 */
export function imageImport(method: string, path: string, body: unknown, socket: string, run = importDisk) {
  if (method === 'GET') {
    const status = imports.get(path.slice(IMAGE_IMPORT_PATH.length + 1))
    return status ? sync(status) : error(404, 'No such import on this node.')
  }
  if (method !== 'PUT' || !isImageImport(body)) return error(400, 'The body is not an image import.')
  if (!imports.has(body.id) || imports.get(body.id)!.state === 'failed') {
    imports.set(body.id, { state: 'running' })
    run({ ...body, socket }).then(
      (made) => imports.set(body.id, { state: 'done', ...made }),
      (e: Error) => imports.set(body.id, { state: 'failed', error: e.message }),
    )
  }
  return sync(imports.get(body.id)!)
}
