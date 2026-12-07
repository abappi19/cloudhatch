import { inProject } from '../queries/resource.query'
import { ApiError, ok } from './api.service'

/** A URL that reads (GET) or writes (PUT) one object for a few minutes, straight from the object store. */
export const presignObject = (project: string, id: string, key: string, method: 'GET' | 'PUT') =>
  ok(inProject(project).buckets({ bucket: id }).presign.post({ key, method, expiresIn: 300 }))

/** Uploads a file to `key` through a presigned PUT, so the bytes go to the object store, not through the API. */
export async function uploadObject(project: string, id: string, key: string, file: File) {
  const { url } = await presignObject(project, id, key, 'PUT')
  const res = await fetch(url, { method: 'PUT', body: file, headers: { 'content-type': file.type || 'application/octet-stream' } })
  if (!res.ok) throw new ApiError(res.status, `The object store refused the upload: ${res.status}`)
}

export const deleteObject = (project: string, id: string, key: string) =>
  ok(inProject(project).buckets({ bucket: id }).objects.delete(undefined, { query: { key } }))

export const setGrant = (project: string, id: string, key: string, access: 'read' | 'read-write') =>
  ok(inProject(project).buckets({ bucket: id }).grants({ key }).put({ access }))

export const removeGrant = (project: string, id: string, key: string) => ok(inProject(project).buckets({ bucket: id }).grants({ key }).delete())
