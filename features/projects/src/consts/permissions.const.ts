import type { Role } from '@cloudhatch/feature-iam'

/**
 * The one permission table: the least project role each action needs. Actions are `<resource>.<verb>`.
 * An action not listed here needs `viewer` when its verb is `list`, `get` or `read`, and `editor`
 * otherwise (`projectScope` checks `<area>.read` and `<area>.change`), so a feature lists only what needs more (or less) than that. Cluster admins may do anything.
 */
export const permissions: Record<string, Role> = {
  'project.change': 'admin',
  'members.change': 'admin',
  'service-account.change': 'admin',
  // Reading a secret's value is more than seeing it exists (`secrets.read`).
  'secret.read': 'editor',
}

export const rank: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 }

/** The least role `action` needs on a project. */
export const minRole = (action: string): Role => permissions[action] ?? (/\.(list|get|read)$/.test(action) ? 'viewer' : 'editor')
