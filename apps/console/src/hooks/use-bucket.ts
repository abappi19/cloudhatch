import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QUERY_KEYS } from '../consts/query-key.const'
import { listObjects } from '../queries/bucket.query'
import { deleteObject, uploadObject } from '../services/bucket.service'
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
