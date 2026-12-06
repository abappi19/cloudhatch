// ponytail: read here, not through @cloudhatch/core's env, until core checks it with the rest. Unset means
// no VictoriaLogs: lines are dropped and searches come back empty.
export const VICTORIALOGS_URL = process.env.CLOUDHATCH_VICTORIALOGS_URL
