import { env } from '@cloudhatch/core/consts/env'

// Unset means no VictoriaLogs: lines are dropped and searches come back empty.
export const VICTORIALOGS_URL = env.CLOUDHATCH_VICTORIALOGS_URL
