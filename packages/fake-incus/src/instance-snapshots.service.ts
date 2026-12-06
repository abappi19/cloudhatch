// The fake's instance snapshots: each a copy of the instance's config and devices, taken and deleted by an
// operation, and restored by a PUT with `restore`, as Incus does.

type Instance = { name: string; project: string; config: Record<string, string>; devices: Record<string, unknown> }
type Snapshot = { name: string; created_at: string; stateful: boolean; config: Record<string, string>; devices: Record<string, unknown> }
type Answer = (code: number, body?: unknown) => Response

export function fakeInstanceSnapshots() {
  const snapshots = new Map<string, Map<string, Snapshot>>() // by `<project>/<instance>`
  const of = (instance: Instance) => {
    const key = `${instance.project}/${instance.name}`
    if (!snapshots.has(key)) snapshots.set(key, new Map())
    return snapshots.get(key)!
  }

  /** Answers /1.0/instances/<name>/snapshots… and a PUT with `restore`, or returns undefined for anything else. */
  function handle(
    method: string,
    instance: Instance,
    sub: string | undefined,
    snapshotName: string | undefined,
    body: Record<string, unknown> | undefined,
    answer: Answer,
    operation: (resource: string, err?: string) => Response,
  ) {
    const path = `/1.0/instances/${instance.name}`
    if (!sub && method === 'PUT' && body?.restore) {
      const snapshot = of(instance).get(String(body.restore))
      if (!snapshot) return operation(path, 'Snapshot not found')
      Object.assign(instance, { config: { ...snapshot.config }, devices: structuredClone(snapshot.devices) })
      return operation(path)
    }
    if (sub !== 'snapshots') return undefined
    const taken = of(instance)
    if (!snapshotName && method === 'GET') return answer(200, [...taken.values()])
    if (!snapshotName && method === 'POST') {
      const name = String(body?.name)
      if (taken.has(name)) return operation(path, 'Snapshot by that name already exists')
      taken.set(name, {
        name,
        created_at: new Date().toISOString(),
        stateful: false,
        config: { ...instance.config },
        devices: structuredClone(instance.devices),
      })
      return operation(path)
    }
    if (snapshotName && method === 'DELETE') {
      if (!taken.delete(snapshotName)) return answer(404, 'Snapshot not found')
      return operation(path)
    }
    return answer(405)
  }

  return { snapshots, handle }
}
