import type { Principal } from '@cloudhatch/core/middlewares/guard'

/** Whether the caller is a cluster admin: the admin token, or a user with `admin`. */
export const isAdmin = (principal: Principal | null) => principal?.kind === 'admin' || (principal?.kind === 'user' && principal.admin)
