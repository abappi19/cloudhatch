import { hostname } from 'node:os'

/** A node name from `name` (this machine's hostname by default), in the characters node names allow. */
export const nodeName = (name = hostname()) => name.toLowerCase().replace(/[^a-z0-9-]/g, '-')
