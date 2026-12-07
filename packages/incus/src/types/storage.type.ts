// The storage parts of the Incus REST API cloudhatch uses: custom volumes in a storage pool and their
// snapshots (https://linuxcontainers.org/incus/docs/main/rest-api-spec/). Field names are Incus's own.

/** A new custom volume. `block` volumes attach to VMs as disks; `config.size` is like `10GiB`. */
export type StorageVolumesPost = { name: string; content_type?: 'filesystem' | 'block'; description?: string; config?: Record<string, string> }
/** PUT replaces `config`; with `restore` set it rolls the volume back to that snapshot instead. */
export type StorageVolumePut = { description?: string; config?: Record<string, string>; restore?: string }
export type StorageVolume = {
  name: string
  type: 'custom' | 'container' | 'virtual-machine' | 'image'
  content_type: 'filesystem' | 'block' | 'iso'
  description: string
  config: Record<string, string>
  /** What uses it: `/1.0/instances/<name>` for each instance it is attached to. */
  used_by: string[]
  location: string
  project: string
  created_at: string
}
export type StorageVolumeSnapshot = {
  name: string
  content_type: string
  description: string
  config: Record<string, string>
  created_at: string
  expires_at: string | null
}
