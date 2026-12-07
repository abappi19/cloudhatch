import { Elysia } from 'elysia'
import { guard } from '@cloudhatch/core/middlewares/guard'
import { listProjects } from '../../services/projects.service'
import { projectRoutes } from './[project]'

export const projectsRoutes = new Elysia({ prefix: '/projects' })
  .use(guard)
  .get('', ({ principal }) => listProjects(principal), {
    detail: { summary: 'List your projects', description: 'Across every org: the ones you have a role in, or every one for a cluster admin.' },
  })
  .use(projectRoutes)
