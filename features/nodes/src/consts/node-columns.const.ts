import { getTableColumns } from 'drizzle-orm'
import { nodes } from '@cloudhatch/db/schema/nodes.schema'

const { secretHash: _, ...columns } = getTableColumns(nodes)
/** A node's columns as the API shows them: everything but the secret's hash. */
export const NODE_COLUMNS = columns
