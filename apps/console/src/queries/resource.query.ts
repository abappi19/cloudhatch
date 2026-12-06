import { api, http, ok } from '../services/api.service'
import { findService } from '../consts/services.const'
import type { Activity, Resource } from '../types/resource.type'

/** The API path of a kind's collection: per project, or cluster-wide for the identity kinds. */
export const collectionPath = (project: string, kind: string) => (findService(kind)?.cluster ? `/v1/iam/${kind}` : `/v1/projects/${project}/${kind}`)

export const listProjects = () => ok(api.v1.projects.get())

export const listResources = <T extends Resource = Resource>(project: string, kind: string) => http<T[]>('GET', collectionPath(project, kind))

export const getResource = <T extends Resource = Resource>(project: string, kind: string, id: string) =>
  http<T>('GET', `${collectionPath(project, kind)}/${encodeURIComponent(id)}`)

/** A project's activity, newest first, or one resource's. */
export const listActivity = (project: string, resourceId?: string) =>
  http<{ items: Activity[]; next: number | null }>(
    'GET',
    `/v1/projects/${project}/activity${resourceId ? `?resourceId=${encodeURIComponent(resourceId)}` : ''}`,
  )
