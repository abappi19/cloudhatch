/** The region segment of every ARN: a cluster is one region. */
export const REGION = 'local'

/** What an ID's prefix says about the resource: the AWS service and resource type its ARN names. */
const KINDS: Record<string, [service: string, type: string]> = {
  i: ['ec2', 'instance'],
  vol: ['ec2', 'volume'],
  snap: ['ec2', 'snapshot'],
  ami: ['ec2', 'image'],
  key: ['ec2', 'key-pair'],
  vpc: ['ec2', 'vpc'],
  subnet: ['ec2', 'subnet'],
  sg: ['ec2', 'security-group'],
  eipalloc: ['ec2', 'elastic-ip'],
  asg: ['autoscaling', 'autoScalingGroup'],
  lb: ['elasticloadbalancing', 'loadbalancer'],
  tg: ['elasticloadbalancing', 'targetgroup'],
  zone: ['route53', 'hostedzone'],
  alm: ['cloudwatch', 'alarm'],
  cert: ['acm', 'certificate'],
  sec: ['secretsmanager', 'secret'],
  stk: ['cloudformation', 'stack'],
  usr: ['iam', 'user'],
}

/** An ARN as AWS shapes them: `arn:cloudhatch:<service>:<region>:<project>:<type>/<id>`. */
export const arn = (service: string, project: string, type: string, id: string) => `arn:cloudhatch:${service}:${REGION}:${project}:${type}/${id}`

/** The ARN of a resource row, by its ID's prefix (and an S3 bucket's by its name, as `arn:…:s3:::name`), or undefined for a row with no ARN. */
export function arnOf(row: { id?: unknown; name?: unknown; projectId?: unknown }, project?: string) {
  if (typeof row.id !== 'string') return undefined
  const prefix = row.id.slice(0, row.id.indexOf('-'))
  if (prefix === 'bkt') return typeof row.name === 'string' ? `arn:cloudhatch:s3:::${row.name}` : undefined
  const kind = KINDS[prefix]
  const account = typeof row.projectId === 'string' ? row.projectId : project
  return kind && account ? arn(kind[0], account, kind[1], row.id) : undefined
}

/** Adds `arn` to a response's resource rows (one, or a list), in place. `project` is the one in the request's path. */
export function addArns(response: unknown, project?: string) {
  for (const row of Array.isArray(response) ? response : [response]) {
    if (row && typeof row === 'object' && Object.getPrototypeOf(row) === Object.prototype && !('arn' in row)) {
      const value = arnOf(row, project)
      if (value) (row as { arn?: string }).arn = value
    }
  }
}

/** The cluster's one availability zone, named as AWS names them: the region and a letter. */
export const ZONE = `${REGION}-a`
