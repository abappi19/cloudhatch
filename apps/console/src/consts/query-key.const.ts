// Every TanStack Query key. Project data keys by project first, so switching projects never shows another's rows.
export const QUERY_KEYS = {
  me: ['me'],
  setup: ['setup'],
  projects: ['projects'],
  clusterHealth: ['cluster', 'health'],
  backups: ['cluster', 'backups'],
  drain: (node: string) => ['cluster', 'drain', node],
  members: (project: string) => ['members', project],
  userData: (project: string, id: string) => ['user-data', project, id],
  // Under the zone's and the secret's rows, so reloading the list reloads them.
  records: (project: string, zone: string) => ['resources', project, 'dns-zones', zone, 'records'],
  stack: (project: string, name: string) => ['resources', project, 'stacks', name],
  drift: (project: string, name: string) => ['resources', project, 'stacks', name, 'drift'],
  schedulePreview: (project: string, cron: string, timeZone: string) => ['schedule-preview', project, cron, timeZone],
  resourceTypes: ['resource-types'],
  runs: (project: string, id: string) => ['resources', project, 'schedules', id, 'runs'],
  secret: (project: string, id: string) => ['resources', project, 'secrets', id],
  secretValue: (project: string, id: string) => ['resources', project, 'secrets', id, 'value'],
  bucketGrants: (project: string, id: string) => ['resources', project, 'buckets', id, 'grants'],
  bucketObjects: (project: string, id: string, prefix: string) => ['resources', project, 'buckets', id, 'objects', prefix],
  instanceTypes: ['instance-types'],
  // A project's collection of one kind (`instances`, `volumes`…), and one resource under it.
  resources: (project: string, kind: string) => ['resources', project, kind],
  resource: (project: string, kind: string, id: string) => ['resources', project, kind, id],
  metric: (project: string, resourceId: string, metric: string) => ['metrics', project, resourceId, metric],
  activity: (project: string, resource?: string) => ['activity', project, resource ?? ''],
}
