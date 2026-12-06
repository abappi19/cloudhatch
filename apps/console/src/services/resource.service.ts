import { collectionPath } from '../queries/resource.query'
import type { Resource } from '../types/resource.type'
import { http } from './api.service'

export const createResource = <T extends Resource>(project: string, kind: string, body: object) => http<T>('POST', collectionPath(project, kind), body)

export const deleteResource = (project: string, kind: string, id: string) =>
  http<unknown>('DELETE', `${collectionPath(project, kind)}/${encodeURIComponent(id)}`)
