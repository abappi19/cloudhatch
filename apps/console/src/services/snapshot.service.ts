import { inProject } from '../queries/resource.query'
import type { CreateSnapshotValues } from '../schemas/create-snapshot.schema'
import { ok } from './api.service'

export const createSnapshot = (project: string, { sourceId, name }: CreateSnapshotValues) => ok(inProject(project).snapshots.post({ volumeId: sourceId, name }))

export const createInstanceSnapshot = (project: string, { sourceId, name }: CreateSnapshotValues) =>
  ok(inProject(project)['instance-snapshots'].post({ instanceId: sourceId, name }))

/** Rolls the source back to the snapshot. The API needs the volume detached, or the instance stopped. */
export const restoreSnapshot = (project: string, kind: 'snapshots' | 'instance-snapshots', id: string): Promise<unknown> =>
  kind === 'snapshots'
    ? ok(inProject(project).snapshots({ snapshot: id }).restore.post())
    : ok(inProject(project)['instance-snapshots']({ snapshot: id }).restore.post())
