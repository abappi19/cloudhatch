import { useMutation } from '@tanstack/react-query'
import { restoreSnapshot } from '../services/snapshot.service'
import { useInvalidate, useProject } from './use-resources'

/** Rolls a volume or an instance back to a snapshot; its list reloads after. */
export function useRestore(kind: 'snapshots' | 'instance-snapshots') {
  const project = useProject()
  const invalidate = useInvalidate(kind === 'snapshots' ? 'volumes' : 'instances')
  return useMutation({ mutationFn: (id: string) => restoreSnapshot(project, kind, id), onSuccess: invalidate })
}
