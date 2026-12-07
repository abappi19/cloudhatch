import { Elysia } from 'elysia'
import { logsRoute } from './routes/logs.route'

export { shipLogs, type LogLine } from './services/ship.service'

/** Instance and service logs: shipped to VictoriaLogs and searched per project. */
export const logsFeature = new Elysia({ name: 'feature-logs', prefix: '/v1/projects/:project/logs' }).use(logsRoute)
