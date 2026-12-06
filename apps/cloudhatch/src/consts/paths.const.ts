/** Where a joined node keeps its control plane URL, node ID and secret (root-only file). */
export const NODE_CONFIG = process.env.CLOUDHATCH_NODE_CONFIG ?? '/etc/cloudhatch/node.json'

/** The control plane's database, as @cloudhatch/db opens it. */
export const DB_PATH = process.env.CLOUDHATCH_DB ?? 'data/cloudhatch.db'
