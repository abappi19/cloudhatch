// The AWS coverage page: each AWS service against what cloudhatch has, worked out from the API's routes,
// its managed engines, the EC2 API's actions and the stack resource types, so it changes with the code.
// Only the list of AWS services and the notes on partial ones are written by hand.

type Spec = {
  paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: { properties?: Record<string, { enum?: unknown[] }> } }> } }>>
}
type Has = { path?: string; engine?: string }
type Row = { aws: string; cloudhatch: string; page?: string; has: Has; partial?: string; stacks?: string }

// Which cloudhatch part answers each AWS service. `has` is how to find it in the code; `partial` says what is missing.
const rows: [group: string, Row[]][] = [
  [
    'Compute',
    [
      {
        aws: 'EC2 instances',
        cloudhatch: 'Instances',
        page: 'services/instances',
        has: { path: '/instances' },
        partial: 'VMs and system containers from a fixed list of instance types',
        stacks: 'compute',
      },
      {
        aws: 'EC2 Auto Scaling',
        cloudhatch: 'Auto-scaling groups',
        page: 'services/auto-scaling',
        has: { path: '/autoscaling-groups' },
        partial: 'Target tracking on one metric; no scheduled or step scaling',
      },
      { aws: 'AMIs', cloudhatch: 'Images', page: 'services/images', has: { path: '/images' } },
      { aws: 'EC2 key pairs', cloudhatch: 'Key pairs', page: 'services/key-pairs', has: { path: '/key-pairs' } },
      { aws: 'EBS volumes and snapshots', cloudhatch: 'Volumes and snapshots', page: 'services/volumes', has: { path: '/volumes' } },
      { aws: 'Lambda', cloudhatch: '', has: {} },
      { aws: 'ECS, EKS', cloudhatch: '', has: {} },
      { aws: 'ECR', cloudhatch: 'Container registry', page: 'services/container-registry', has: { engine: 'zot' } },
    ],
  ],
  [
    'Storage',
    [
      {
        aws: 'S3',
        cloudhatch: 'Buckets',
        page: 'services/buckets',
        has: { path: '/buckets' },
        partial: 'Access by key grants and public reads; no bucket policies or versioning',
        stacks: 'storage',
      },
      { aws: 'S3 static website hosting', cloudhatch: 'Static sites', has: { path: '/sites' } },
      { aws: 'EFS', cloudhatch: '', has: {} },
      { aws: 'S3 Glacier', cloudhatch: '', has: {} },
    ],
  ],
  [
    'Networking',
    [
      { aws: 'VPC, subnets, NAT', cloudhatch: 'VPCs', page: 'services/vpcs', has: { path: '/vpcs' }, stacks: 'network' },
      { aws: 'Security groups', cloudhatch: 'Security groups', page: 'services/vpcs#security-groups', has: { path: '/security-groups' } },
      {
        aws: 'Elastic IPs',
        cloudhatch: 'Elastic IPs',
        page: 'services/vpcs#elastic-ips',
        has: { path: '/elastic-ips' },
        partial: 'No address pool: you bring the address',
      },
      { aws: 'Elastic Load Balancing (NLB, ALB)', cloudhatch: 'Load balancers', page: 'services/load-balancers', has: { path: '/load-balancers' } },
      {
        aws: 'Route 53',
        cloudhatch: 'DNS zones',
        page: 'services/dns',
        has: { path: '/dns-zones' },
        partial: 'Hosted zones and records; no health checks or routing policies',
      },
      { aws: 'CloudFront', cloudhatch: '', has: {} },
    ],
  ],
  [
    'Databases and messaging',
    [
      { aws: 'RDS for PostgreSQL', cloudhatch: 'Managed PostgreSQL', page: 'services/managed-services', has: { engine: 'postgresql' } },
      { aws: 'RDS for MySQL, Aurora', cloudhatch: '', has: {} },
      { aws: 'ElastiCache', cloudhatch: 'ElastiCache for Valkey', page: 'services/managed-services#elasticache-for-valkey', has: { engine: 'valkey' } },
      {
        aws: 'SQS, SNS',
        cloudhatch: 'NATS queues and topics',
        page: 'services/managed-services#nats-queues-and-topics',
        has: { engine: 'nats' },
        partial: "Over cloudhatch's own HTTP API, not the SQS and SNS APIs",
      },
      { aws: 'DynamoDB', cloudhatch: '', has: {} },
      { aws: 'SES', cloudhatch: 'Email', page: 'services/email', has: { path: '/email' } },
    ],
  ],
  [
    'Monitoring and operations',
    [
      {
        aws: 'CloudWatch metrics',
        cloudhatch: 'Monitoring',
        page: 'services/monitoring',
        has: { path: '/metrics' },
        partial: 'Five instance metrics; no custom metrics',
      },
      { aws: 'CloudWatch Logs', cloudhatch: 'Logs', page: 'services/monitoring#logs', has: { path: '/logs' } },
      { aws: 'CloudWatch alarms', cloudhatch: 'Alarms', page: 'services/alarms', has: { path: '/alarms' }, partial: 'Webhook actions only' },
      { aws: 'CloudTrail', cloudhatch: 'Activity log', page: 'services/activity', has: { path: '/activity' } },
      { aws: 'EventBridge Scheduler', cloudhatch: 'Scheduled jobs', page: 'services/scheduled-jobs', has: { path: '/schedules' } },
      { aws: 'CloudFormation', cloudhatch: 'Stacks', has: { path: '/stacks' } },
    ],
  ],
  [
    'Security and identity',
    [
      { aws: 'IAM', cloudhatch: 'IAM', page: 'services/iam', has: { path: '/v1/iam' }, partial: 'Users, service accounts and project roles; no policies' },
      { aws: 'Secrets Manager', cloudhatch: 'Secrets', page: 'services/secrets', has: { path: '/secrets' }, partial: 'No automatic rotation' },
      {
        aws: 'Certificate Manager',
        cloudhatch: 'HTTPS',
        page: 'services/exposure',
        has: { path: '/v1/exposure' },
        partial: "The console's certificate; load balancers take an uploaded one",
      },
      { aws: 'KMS', cloudhatch: '', has: {} },
    ],
  ],
]

// The EC2 actions people reach for first, checked against what the EC2 API answers.
const ec2Common = [
  'RunInstances',
  'DescribeInstances',
  'StartInstances',
  'StopInstances',
  'RebootInstances',
  'TerminateInstances',
  'ModifyInstanceAttribute',
  'DescribeImages',
  'CreateImage',
  'DeregisterImage',
  'DescribeInstanceTypes',
  'CreateKeyPair',
  'ImportKeyPair',
  'DescribeKeyPairs',
  'DeleteKeyPair',
  'CreateVolume',
  'DescribeVolumes',
  'AttachVolume',
  'DetachVolume',
  'DeleteVolume',
  'CreateSnapshot',
  'DescribeSnapshots',
  'DeleteSnapshot',
  'CreateSecurityGroup',
  'DescribeSecurityGroups',
  'DeleteSecurityGroup',
  'AuthorizeSecurityGroupIngress',
  'AuthorizeSecurityGroupEgress',
  'RevokeSecurityGroupIngress',
  'RevokeSecurityGroupEgress',
  'AllocateAddress',
  'DescribeAddresses',
  'AssociateAddress',
  'DisassociateAddress',
  'ReleaseAddress',
  'CreateVpc',
  'DescribeVpcs',
  'DeleteVpc',
  'CreateSubnet',
  'DescribeSubnets',
  'DeleteSubnet',
  'CreateTags',
  'DescribeTags',
  'DescribeRegions',
  'DescribeAvailabilityZones',
]

export function coveragePage(spec: Spec, ec2Actions: string[], resourceTypes: string[]) {
  const paths = Object.keys(spec.paths)
  const engines = new Set<unknown>(
    Object.values(spec.paths)
      .flatMap((methods) => Object.values(methods))
      .flatMap((op) => op.requestBody?.content['application/json']?.schema.properties?.engine?.enum ?? []),
  )
  const found = ({ path, engine }: Has) => (path ? paths.some((p) => p.includes(path)) : engine ? engines.has(engine) : false)
  const inStacks = (service?: string) => (service && resourceTypes.some((t) => t.startsWith(`cloudhatch::${service}::`)) ? 'yes' : '')
  const sections = rows.map(([group, list]) => {
    const lines = list.map((r) => {
      const has = found(r.has)
      const status = !has ? 'Not yet' : r.partial ? `Partial: ${r.partial}` : 'Yes'
      const name = has && r.page ? `[${r.cloudhatch}](/docs/${r.page})` : r.cloudhatch
      return `| ${r.aws} | ${name} | ${status} | ${has ? inStacks(r.stacks) : ''} |`
    })
    return `## ${group}\n\n| AWS | cloudhatch | Has it | In stacks |\n| --- | --- | --- | --- |\n${lines.join('\n')}`
  })
  const supported = new Set(ec2Actions)
  const extra = ec2Actions.filter((a) => !ec2Common.includes(a))
  const ec2 = [...ec2Common, ...extra].map((a) => `| \`${a}\` | ${supported.has(a) ? 'Yes' : 'Not yet'} |`)
  return `---
title: AWS coverage
description: Which AWS services and EC2 API actions cloudhatch has, by service.
---

{/* Generated by apps/docs/scripts/gen.ts. Don't edit it here: change the code it comes from and run \`bun run gen\`. */}

Each row says whether cloudhatch has an AWS service's counterpart: yes, partly (with what's missing), or not yet. Most are cloudhatch's own API, laid out like AWS's; the [S3 and EC2 endpoints](/docs/aws/aws-cli) take the AWS tools directly. "In stacks" marks the ones a stack can declare.

${sections.join('\n\n')}

## EC2 API actions

The [EC2 endpoint](/docs/aws/aws-cli#ec2) answers these actions:

| Action | Supported |
| --- | --- |
${ec2.join('\n')}
`
}
