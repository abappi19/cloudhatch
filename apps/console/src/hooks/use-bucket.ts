import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listGrants, listObjects } from '../queries/bucket.query'
import { deleteObject, removeGrant, setGrant, uploadObject } from '../services/bucket.service'
import { useProject } from './use-resources'

export function useBucketObjects(id: string, prefix: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.bucketObjects(project, id, prefix), queryFn: () => listObjects(project, id, prefix) })
}

/** Uploads and deletes objects, then reloads the folder they were in. */
export function useBucketObjectChanges(id: string, prefix: string) {
  const project = useProject()
  const client = useQueryClient()
  const onSuccess = () => client.invalidateQueries({ queryKey: QUERY_KEYS.bucketObjects(project, id, prefix) })
  return {
    upload: useMutation({ mutationFn: (files: File[]) => Promise.all(files.map((f) => uploadObject(project, id, prefix + f.name, f))), onSuccess }),
    remove: useMutation({ mutationFn: (key: string) => deleteObject(project, id, key), onSuccess }),
  }
}

export function useBucketGrants(id: string) {
  const project = useProject()
  return useQuery({ queryKey: QUERY_KEYS.bucketGrants(project, id), queryFn: () => listGrants(project, id) })
}

/** Gives an access key access to the bucket, or takes it away, then reloads the list. */
export function useBucketGrantChanges(id: string) {
  const project = useProject()
  const client = useQueryClient()
  const onSuccess = () => client.invalidateQueries({ queryKey: QUERY_KEYS.bucketGrants(project, id) })
  return {
    grant: useMutation({ mutationFn: ({ key, access }: { key: string; access: 'read' | 'read-write' }) => setGrant(project, id, key, access), onSuccess }),
    revoke: useMutation({ mutationFn: (key: string) => removeGrant(project, id, key), onSuccess }),
  }
}
