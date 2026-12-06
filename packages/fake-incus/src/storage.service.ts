// The fake's custom storage volumes and their snapshots, per Incus project and pool. Volumes answer
// synchronously and snapshots with an operation, as Incus does. A volume is in use while an instance has it
// as a disk device, and Incus won't delete it then.

type Snapshot = { name: string; content_type: string; description: string; config: Record<string, string>; created_at: string; expires_at: null }
type Volume = {
  name: string
  type: 'custom'
  content_type: string
  description: string
  config: Record<string, string>
  location: string
  project: string
  created_at: string
}
type Item = Record<string, unknown>
type Answer = (code: number, body?: unknown) => Response
type Instances = Map<string, { name: string; project: string; devices: Record<string, unknown> }>

export function fakeStorage(instances: Instances, pools: string[]) {
  const volumes = new Map<string, Volume & { snapshots: Map<string, Snapshot> }>() // by `<project>/<pool>/<name>`

  const usedBy = (project: string, pool: string, name: string) =>
    [...instances.values()]
      .filter(
        (i) =>
          i.project === project &&
          Object.values(i.devices).some((d) => (d as Item).type === 'disk' && (d as Item).pool === pool && (d as Item).source === name),
      )
      .map((i) => `/1.0/instances/${i.name}`)
  const show = (pool: string, { snapshots: _, ...volume }: Volume & { snapshots: unknown }) => ({
    ...volume,
    used_by: usedBy(volume.project, pool, volume.name),
  })

  /** Answers /1.0/storage-pools/<pool>/volumes/custom…, or returns undefined for any other path. */
  function handle(
    method: string,
    parts: string[],
    project: string,
    body: Item | undefined,
    answer: Answer,
    operation: (resource: string, err?: string) => Response,
  ) {
    const [area, pool, kind, type, name, sub, snapshotName] = parts
    if (area !== 'storage-pools') return undefined
    if (!pool || !pools.includes(pool)) return answer(404, 'Storage pool not found')
    if (!kind && method === 'GET') return answer(200, { name: pool, driver: 'dir', status: 'Created' })
    if (kind !== 'volumes' || type !== 'custom') return answer(404, 'Not found')
    const prefix = `${project}/${pool}/`

    if (!name) {
      if (method === 'GET')
        return answer(
          200,
          [...volumes].filter(([key]) => key.startsWith(prefix)).map(([, v]) => show(pool, v)),
        )
      if (method !== 'POST') return answer(405)
      const key = prefix + String(body?.name)
      if (volumes.has(key)) return answer(409, 'Volume by that name already exists')
      volumes.set(key, {
        name: String(body?.name),
        type: 'custom',
        content_type: String(body?.content_type ?? 'filesystem'),
        description: String(body?.description ?? ''),
        config: (body?.config ?? {}) as Record<string, string>,
        location: 'none',
        project,
        created_at: new Date().toISOString(),
        snapshots: new Map(),
      })
      return answer(200, null)
    }
    const volume = volumes.get(prefix + name)
    if (!volume) return answer(404, 'Storage volume not found')
    const path = `/1.0/storage-pools/${pool}/volumes/custom/${name}`

    if (!sub) {
      if (method === 'GET') return answer(200, show(pool, volume))
      if (method === 'DELETE') {
        if (usedBy(project, pool, name).length) return answer(400, 'Storage volume is still in use')
        volumes.delete(prefix + name)
        return answer(200, null)
      }
      if (method !== 'PUT') return answer(405)
      if (body?.restore) {
        const snapshot = volume.snapshots.get(String(body.restore))
        if (!snapshot) return answer(404, 'Storage volume snapshot not found')
        volume.config = { ...snapshot.config }
      } else {
        volume.config = (body?.config ?? {}) as Record<string, string>
        if (body?.description !== undefined) volume.description = String(body.description)
      }
      return answer(200, null)
    }
    if (sub !== 'snapshots') return answer(404, 'Not found')
    if (!snapshotName) {
      if (method === 'GET') return answer(200, [...volume.snapshots.values()])
      if (method !== 'POST') return answer(405)
      const snapshot = String(body?.name)
      if (volume.snapshots.has(snapshot)) return operation(path, 'Snapshot by that name already exists')
      volume.snapshots.set(snapshot, {
        name: snapshot,
        content_type: volume.content_type,
        description: '',
        config: { ...volume.config },
        created_at: new Date().toISOString(),
        expires_at: null,
      })
      return operation(path)
    }
    const snapshot = volume.snapshots.get(snapshotName)
    if (!snapshot) return answer(404, 'Storage volume snapshot not found')
    if (method === 'GET') return answer(200, snapshot)
    if (method !== 'DELETE') return answer(405)
    volume.snapshots.delete(snapshotName)
    return operation(path)
  }

  return { volumes, handle }
}
