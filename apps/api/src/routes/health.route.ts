import { Elysia } from 'elysia'

// Unversioned: only the infrastructure calls it.
export const healthRoute = new Elysia().get('/health', () => 'ok', { detail: { summary: 'Check the API is up' } })
