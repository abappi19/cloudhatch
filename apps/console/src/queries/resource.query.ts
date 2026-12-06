import { http } from '../services/api.service'
import { findService } from '../consts/services.const'
import type { Activity, Project, Resource, Series } from '../types/resource.type'

/** The API path of a kind's collection: per project, or cluster-wide for the identity kinds. */
export const collectionPath = (project: string, kind: string) => (findService(kind)?.cluster ? `/v1/${kind}` : `/v1/projects/${project}/${kind}`)

export const listProjects = () => http<Project[]>('GET', '/v1/projects')

export const listResources = <T extends Resource = Resource>(project: string, kind: string) => http<T[]>('GET', collectionPath(project, kind))

export const getResource = <T extends Resource = Resource>(project: string, kind: string, id: string) =>
  http<T>('GET', `${collectionPath(project, kind)}/${encodeURIComponent(id)}`)

/** The last hour of a resource's metrics. */
export const getMetrics = (project: string, kind: string, id: string) =>
  http<Series[]>('GET', `${collectionPath(project, kind)}/${encodeURIComponent(id)}/metrics`)

/** A project's activity, newest first, or one resource's. */
export const listActivity = (project: string, resourceId?: string) =>
  http<{ items: Activity[]; next: number | null }>(
    'GET',
    `/v1/projects/${project}/activity${resourceId ? `?resourceId=${encodeURIComponent(resourceId)}` : ''}`,
  )
