// The project roles, fixed by the API (features/iam), with what each lets a member do.
export const ROLES = [
  ['viewer', 'Viewer', 'Sees every resource in the project, changes nothing.'],
  ['editor', 'Editor', 'Creates, changes and deletes resources.'],
  ['admin', 'Admin', 'Everything an editor does, and manages members and quotas.'],
] as const

export type Role = (typeof ROLES)[number][0]
